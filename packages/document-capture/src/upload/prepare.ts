import { CaptureError } from "../errors";
import { SDK_VERSION } from "../index";
import { sanitiseProcessingMetadata } from "../metadata";
import { MODE_POLICIES, type CaptureMode } from "../modes";
import { assertOperationAllowed } from "../policy";
import { MIME_EXTENSION } from "../runtime/mime";
import { sha256Hex, sha256OfFile } from "../runtime/sha256";
import type { Clock, TempFileStore } from "../runtime/ports";
import { systemClock } from "../runtime/ports";
import { hasEdits, type EditApplier } from "../session/edits";
import type { SessionPage } from "../session/session";
import type { AdapterId, PageMime, ProcessingMetadata, TempFileRef, TransformRecord, UploadPart, UploadPreparation } from "../types";
import { DEFAULT_CHUNK_BYTES, planChunks, type ChunkSpec } from "./chunks";
import { canStripInSdk, stripMetadata } from "./strip";

/**
 * Upload preparation.
 *
 * Document modes: the upload is a DELIVERY COPY. Edits are applied (if any, by an injected applier), image metadata (EXIF, GPS, XMP, comments, thumbnails) is stripped
 * for JPEG and PNG, and the copy is hashed. For CONSENT and HISTORICAL modes the unmodified original is also prepared, as a separate part, per the retention rule.
 * Every other mode (clinical original, DICOM, Aesthetics, calibrated input, generic import): the SDK never writes a new byte. The file is hashed and uploaded as captured,
 * and the part says `metadataStrippedBySdk: false` so the server removes location data from the copies it delivers. A clinical original is never replaced or re-encoded here.
 * Client checksums are hints; the server scan is the authority.
 */
export interface PreparedPart extends UploadPart {
  readonly role: "DELIVERY_COPY" | "ORIGINAL_AS_CAPTURED";
  readonly metadataStrippedBySdk: boolean;
  readonly chunks: readonly ChunkSpec[];
}
export interface PreparedUpload extends UploadPreparation {
  readonly parts: readonly PreparedPart[];
  readonly retainedOriginals: readonly PreparedPart[];
  readonly chunkBytes: number;
  /** Files that exist only for the upload (delivery copies). Deleted with the session. */
  readonly deliveryFiles: readonly TempFileRef[];
  /** Captured files that are no longer needed once the delivery copies exist. The controller deletes them right after preparation. */
  readonly supersededFiles: readonly TempFileRef[];
}

export interface PrepareDeps {
  readonly store: TempFileStore;
  readonly clock?: Clock;
  readonly sdkVersion?: string;
  readonly chunkBytes?: number;
  readonly editApplier?: EditApplier;
}
export interface PrepareInput { readonly requestId: string; readonly mode: CaptureMode; readonly adapterId: AdapterId; readonly pages: readonly SessionPage[] }

const ascii = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const filename = (prefix: string, n: number, mime: PageMime) => `${prefix}-${String(n + 1).padStart(3, "0")}.${MIME_EXTENSION[mime]}`;

export async function prepareUpload(input: PrepareInput, deps: PrepareDeps): Promise<PreparedUpload> {
  const { mode, pages, requestId } = input;
  const policy = MODE_POLICIES[mode];
  const clock = deps.clock ?? systemClock;
  const started = clock.now();
  const chunkBytes = deps.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  if (pages.length === 0) throw new CaptureError("INTERNAL");
  assertOperationAllowed(mode, "READ");
  assertOperationAllowed(mode, "HASH");

  const created: TempFileRef[] = [];
  const superseded: TempFileRef[] = [];
  const transforms: TransformRecord[] = [];
  const addTransform = (t: TransformRecord) => { if (!transforms.some((x) => x.op === t.op && x.by === t.by)) transforms.push(t); };
  const parts: PreparedPart[] = [];
  const originals: PreparedPart[] = [];

  try {
    for (let n = 0; n < pages.length; n++) {
      const page = pages[n];
      let file = page.file; let mime = page.mime; let size = page.byteSize;
      let stripped = false; let digest: string | undefined;

      if (policy.transformsAllowed) {
        if (hasEdits(page.edits)) {
          if (!deps.editApplier) throw new CaptureError("DEVICE_UNSUPPORTED"); // pending rotate or crop with nothing able to apply it
          if (page.edits.rotation !== 0) { assertOperationAllowed(mode, "ROTATE"); addTransform({ op: "ROTATE", by: "SDK_OPTIMISER" }); }
          if (page.edits.crop) { assertOperationAllowed(mode, "CROP"); assertOperationAllowed(mode, "PERSPECTIVE_CORRECT"); addTransform({ op: "CROP", by: "SDK_OPTIMISER" }); addTransform({ op: "PERSPECTIVE_CORRECT", by: "SDK_OPTIMISER" }); }
          const r = await deps.editApplier.apply({ requestId, file, mime, edits: page.edits, mode });
          created.push(r.file); file = r.file; mime = r.mime; size = r.byteSize;
        }
        if (canStripInSdk(mime)) {
          assertOperationAllowed(mode, "METADATA_STRIP");
          const bytes = stripMetadata(mime as "image/jpeg" | "image/png", await deps.store.read(file, 0, size));
          const copy = await deps.store.write(requestId, bytes, mime);
          created.push(copy);
          if (file !== page.file) superseded.push(file); // the edited intermediate is not needed once the stripped copy exists
          file = copy; size = bytes.length; digest = sha256Hex(bytes); stripped = true;
          addTransform({ op: "METADATA_STRIP", by: "SDK_OPTIMISER" });
        }
        if (policy.retainOriginalAlongside) {
          const od = await sha256OfFile(deps.store, page.file, page.byteSize);
          originals.push(makePart(page, page.file, page.mime, page.byteSize, od, "ORIGINAL_AS_CAPTURED", false, n, chunkBytes, "original"));
        } else if (file !== page.file) superseded.push(page.file);
      } else if (hasEdits(page.edits)) {
        throw new CaptureError("TRANSFORMATION_FORBIDDEN"); // cannot be reached through the reducer; guards a hand-built state
      }

      digest ??= await sha256OfFile(deps.store, file, size);
      parts.push(makePart(page, file, mime, size, digest, policy.transformsAllowed ? "DELIVERY_COPY" : "ORIGINAL_AS_CAPTURED", stripped, n, chunkBytes, "page"));
    }
  } catch (e) {
    for (const f of created) await deps.store.delete(f).catch(() => undefined);
    throw e;
  }

  const digests = [...parts, ...originals].map((p) => p.sha256);
  const metadata: ProcessingMetadata = sanitiseProcessingMetadata({
    sdkVersion: deps.sdkVersion ?? SDK_VERSION, adapterId: input.adapterId, mode, pageCount: pages.length, transforms,
    originalRetained: originals.length > 0,
    byteSizeBefore: pages.reduce((n, p) => n + p.byteSize, 0), byteSizeAfter: parts.reduce((n, p) => n + p.byteSize, 0),
    compressionProfile: "NONE", durationMs: Math.max(0, clock.now() - started), onDevice: true, contentSha256: sha256Hex(ascii(digests.join("\n"))),
  });
  // Stable across retries of the same session and content, so the server can resume and de-duplicate; different for a new capture of the same paper.
  const idempotencyKey = `kdc1-${sha256Hex(ascii(`kdc1|${requestId}|${mode}|${digests.join(",")}`))}`;
  return { idempotencyKey, mode, parts, retainedOriginals: originals, metadata, clientChecksAreHintsOnly: true, chunkBytes, deliveryFiles: created.filter((f) => !superseded.includes(f)), supersededFiles: superseded };
}

function makePart(page: SessionPage, file: TempFileRef, mime: PageMime, size: number, sha256: string, role: PreparedPart["role"], stripped: boolean, n: number, chunkBytes: number, prefix: string): PreparedPart {
  return { pageId: page.pageId, filename: filename(prefix, n, mime), mime, byteSize: size, sha256, file, role, metadataStrippedBySdk: stripped, chunks: planChunks(size, chunkBytes) };
}
