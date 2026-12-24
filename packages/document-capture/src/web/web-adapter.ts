import { CaptureError } from "../errors";
import { assertEntryAllowed } from "../policy";
import type { CaptureMode } from "../modes";
import { toCaptureError } from "../runtime/errors";
import { acceptForMode, isMimeAllowed, normaliseMime } from "../runtime/mime";
import { randomId, systemClock, type Clock, type RandomSource, type TempFileStore } from "../runtime/ports";
import type { AdapterManifest, CaptureAdapter, CaptureCapabilities, CaptureOutcome, CapturedPage, CaptureRequest, PageMime, PageOrigin, TempFileRef } from "../types";
import { SDK_VERSION } from "../index";
import type { LiveCameraPort } from "./live-camera";

/**
 * Web adapter: file input, the browser's camera capture where supported, an optional live desktop camera (`WebHost.liveCamera`), and PDF import. It is NOT a native scanner and does not claim parity with one:
 * `nativeScanner` is UNAVAILABLE, `scan()` returns SCANNER_UNAVAILABLE, nothing is cropped, deskewed, enhanced or re-encoded (no canvas), so the file the person
 * chose or captured is exactly what the session receives. Quality hints come from the shared quality model, not from this adapter.
 *
 * The browser is injected through `WebHost` (structural types, no DOM lib needed), so the adapter is testable without a browser and has no dependency.
 * File names are never read: a web `File` is used only for its size, type and bytes.
 */
export interface WebFileLike { readonly size: number; readonly type: string; slice(start: number, end: number): { arrayBuffer(): Promise<ArrayBuffer> } }

export interface PickRequest { readonly accept: string; readonly multiple: boolean; /** ask the browser to open the camera (mobile browsers honour it, desktop ones show the file chooser) */ readonly capture?: "environment" }

export interface WebHost {
  /** true when the browser is known to honour the `capture` attribute (mobile browsers). Never guessed: false when unsure. */
  readonly cameraCapture: boolean;
  /**
   * Optional live camera for desktop browsers (getUserMedia, `createLiveCameraPort`). Used only where `cameraCapture` is false: a browser that honours the
   * `capture` attribute keeps using the OS camera. Absent or unavailable means no desktop camera, never a guess.
   */
  readonly liveCamera?: LiveCameraPort;
  /** Opens the chooser. Resolves null when the person cancels. */
  pickFiles(req: PickRequest, signal?: AbortSignal): Promise<readonly WebFileLike[] | null>;
  createObjectUrl(file: WebFileLike): string;
  revokeObjectUrl(url: string): void;
  /** Builds a file from bytes (used for sanitised delivery copies). */
  makeFile(bytes: Uint8Array, mime: string): WebFileLike;
}

export const WEB_MANIFEST: AdapterManifest = { id: "web", platform: "web", vendor: "none", allowedFlavors: ["web"] };

/** Temp store for the web: files live in memory and as object URLs only for the life of the session, never in storage. */
export class WebTempFileStore implements TempFileStore {
  private readonly files = new Map<string, { ref: TempFileRef; file: WebFileLike }>();
  constructor(private readonly host: WebHost, private readonly clock: Clock = systemClock, private readonly random: RandomSource) {}

  add(requestId: string, file: WebFileLike): TempFileRef {
    const ref: TempFileRef = { handle: randomId(this.random), uri: this.host.createObjectUrl(file), createdAtMs: this.clock.now(), requestId, state: "CREATED" };
    this.files.set(ref.handle, { ref, file });
    return ref;
  }
  async read(ref: TempFileRef, offset: number, length: number): Promise<Uint8Array> {
    const e = this.files.get(ref.handle);
    if (!e) throw new CaptureError("TEMP_FILE_MISSING");
    return new Uint8Array(await e.file.slice(offset, offset + length).arrayBuffer());
  }
  async write(requestId: string, bytes: Uint8Array, mime: PageMime): Promise<TempFileRef> { return this.add(requestId, this.host.makeFile(bytes, mime)); }
  async delete(ref: TempFileRef): Promise<void> {
    const e = this.files.get(ref.handle);
    if (!e) return;
    this.host.revokeObjectUrl(e.ref.uri);
    this.files.delete(ref.handle);
  }
  async list(): Promise<readonly TempFileRef[]> { return [...this.files.values()].map((e) => e.ref); }
  async releaseRequest(requestId: string): Promise<void> { for (const e of [...this.files.values()]) if (e.ref.requestId === requestId) await this.delete(e.ref); }
}

export interface WebAdapterOptions {
  readonly host: WebHost;
  readonly store?: WebTempFileStore;
  readonly clock?: Clock;
  readonly random: RandomSource;
  /** Per-file size limit as a client hint. The server limit is the authority. */
  readonly maxFileBytes?: number;
}

export interface WebCapture { readonly adapter: CaptureAdapter; readonly store: WebTempFileStore }

export function createWebCapture(o: WebAdapterOptions): WebCapture {
  const clock = o.clock ?? systemClock;
  const store = o.store ?? new WebTempFileStore(o.host, clock, o.random);
  const host = o.host;

  async function collect(req: CaptureRequest, origin: PageOrigin, source: (signal?: AbortSignal) => Promise<readonly WebFileLike[] | null>, signal?: AbortSignal): Promise<CaptureOutcome> {
    const t0 = clock.now();
    try {
      const files = await source(signal);
      if (files === null || signal?.aborted) return { status: "CANCELLED" };
      if (files.length === 0) return { status: "CANCELLED" };
      if (files.length > req.maxPages) throw new CaptureError("PAGE_LIMIT_EXCEEDED");
      const pages: CapturedPage[] = [];
      let bytes = 0;
      try {
        for (const f of files) {
          const mime = normaliseMime(f.type);
          if (!isMimeAllowed(req.mode, mime)) throw new CaptureError("MIME_NOT_ALLOWED");
          if (o.maxFileBytes !== undefined && f.size > o.maxFileBytes) throw new CaptureError("FILE_TOO_LARGE");
          if (f.size <= 0) throw new CaptureError("TEMP_FILE_MISSING");
          const ref = store.add(req.requestId, f);
          pages.push({ pageId: randomId(o.random), file: ref, mime, byteSize: f.size, origin });
          bytes += f.size;
        }
      } catch (e) { await store.releaseRequest(req.requestId); throw e; }
      // No transformation happens in this adapter: transforms is empty, sizes before and after are equal.
      return { status: "COMPLETED", pages, quality: [], metadata: { sdkVersion: SDK_VERSION, adapterId: "web", mode: req.mode, pageCount: pages.length, transforms: [], originalRetained: false, byteSizeBefore: bytes, byteSizeAfter: bytes, compressionProfile: "NONE", durationMs: Math.max(0, clock.now() - t0), onDevice: true } };
    } catch (e) { return { status: "FAILED", error: toCaptureError(e) }; }
  }

  const adapter: CaptureAdapter = {
    manifest: WEB_MANIFEST,
    async detect(): Promise<CaptureCapabilities> {
      return { adapterId: "web", nativeScanner: "UNAVAILABLE", unavailableReason: "NOT_IMPLEMENTED", multiPage: true, galleryImport: true, rawCamera: host.cameraCapture || host.liveCamera?.available === true, importFile: true, pdfOutput: false, onDeviceProcessing: true, needsNetworkForFirstUse: false };
    },
    async scan(): Promise<CaptureOutcome> { return { status: "FAILED", error: new CaptureError("SCANNER_UNAVAILABLE") }; },
    async captureRaw(req, signal): Promise<CaptureOutcome> {
      try { assertEntryAllowed(req.mode, "RAW_CAMERA"); } catch (e) { return { status: "FAILED", error: toCaptureError(e) }; }
      const one = { ...req, maxPages: 1 };
      if (host.cameraCapture) return collect(one, "RAW_CAMERA", (s) => host.pickFiles({ accept: "image/*", multiple: false, capture: "environment" }, s), signal);
      const live = host.liveCamera;
      if (live?.available) return collect(one, "RAW_CAMERA", async (s) => { const f = await live.run({ mode: req.mode }, s); return f ? [f] : null; }, signal);
      return { status: "FAILED", error: new CaptureError("DEVICE_UNSUPPORTED") };
    },
    async importFiles(req, signal): Promise<CaptureOutcome> {
      try { assertEntryAllowed(req.mode, "IMPORT"); } catch (e) { return { status: "FAILED", error: toCaptureError(e) }; }
      return collect(req, "IMPORT", (s) => host.pickFiles({ accept: acceptForMode(req.mode as CaptureMode), multiple: req.maxPages > 1 }, s), signal);
    },
    async release(requestId): Promise<void> { await store.releaseRequest(requestId); },
  };
  return { adapter, store };
}
