import {
  CAPTURE_ERROR_CODES, CaptureError, SDK_VERSION, TEMP_FILE_MAX_AGE_MS, assertEntryAllowed,
  type CaptureAdapter, type CaptureCapabilities, type CaptureErrorCode, type CaptureOutcome, type CapturedPage, type CaptureRequest,
  type ProcessingMetadata, type TempFileRef, type TransformRecord,
} from "../../../src";
import {
  loadExpoNativeModule,
  type KiorlyDocumentScannerNative, type NativeCameraPermission, type NativeLoader, type NativePageFormat, type NativeScanPage, type NativeScanResult,
} from "./native";
import { IOS_MANIFEST } from "./manifest";

export { IOS_MANIFEST };

/**
 * What the native scanner may do to a page. VisionKit crops and corrects perspective on its own and its screen offers filters; the app cannot observe
 * which filter the person picked, so the superset is declared (never less than what can happen). Serialising the returned bitmap is one format
 * conversion plus one encode. The adapter itself adds nothing: no resize, no extra filter, no metadata edit.
 */
export const IOS_NATIVE_TRANSFORMS: readonly TransformRecord[] = Object.freeze([
  { op: "CROP", by: "NATIVE_SCANNER" },
  { op: "PERSPECTIVE_CORRECT", by: "NATIVE_SCANNER" },
  { op: "ENHANCE_CONTRAST", by: "NATIVE_SCANNER" },
  { op: "FORMAT_CONVERT", by: "NATIVE_SCANNER" },
  { op: "RECOMPRESS", by: "NATIVE_SCANNER" },
] as const);

export interface IosAdapterOptions {
  /** Injected in tests. Defaults to the Expo native module, looked up on first use. */
  readonly loadNative?: NativeLoader;
  readonly now?: () => number;
  /** "jpeg" (default, quality fixed in Swift) or "png" (lossless serialisation, larger files). */
  readonly pageFormat?: NativePageFormat;
  /** Age after which leftover request folders are deleted when the module first loads. Defaults to TEMP_FILE_MAX_AGE_MS (15 minutes). */
  readonly tempMaxAgeMs?: number;
}

export interface IosPageDetails { readonly requestId: string; readonly exifOrientation: number }

/** The shared `CaptureAdapter` plus the iOS-only helpers the shared UI and lifecycle code may use. */
export interface IosVisionKitAdapter extends CaptureAdapter {
  /** Camera permission as iOS reports it right now. Never prompts. UNKNOWN when the module is not available. */
  permissionStatus(): Promise<NativeCameraPermission | "UNKNOWN">;
  /** Deletes one page file immediately (retake). Idempotent. */
  discardPage(ref: TempFileRef): Promise<void>;
  /** EXIF orientation of a saved page. */
  pageDetails(pageId: string): IosPageDetails | undefined;
  /** Deletes request folders older than the age limit. Call from the app lifecycle (background, start). Returns the number removed. */
  purgeStale(): Promise<number>;
}

const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const HANDLE = /^[0-9a-f]{32}$/;
const KNOWN_CODES: ReadonlySet<string> = new Set(CAPTURE_ERROR_CODES);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

const fail = (code: CaptureErrorCode): CaptureOutcome => ({ status: "FAILED", error: new CaptureError(code) });

/** Defensive parse of what the bridge returned. Anything unexpected is rejected as a whole: a half-valid result is never turned into pages. */
function parsePages(pages: unknown): NativeScanPage[] | null {
  if (!Array.isArray(pages) || pages.length === 0) return null;
  const out: NativeScanPage[] = [];
  const seen = new Set<string>();
  for (const p of pages as unknown[]) {
    if (typeof p !== "object" || p === null) return null;
    const o = p as Record<string, unknown>;
    if (typeof o.handle !== "string" || !HANDLE.test(o.handle) || seen.has(o.handle)) return null;
    if (typeof o.uri !== "string" || !o.uri.startsWith("file://")) return null;
    if (o.mime !== "image/jpeg" && o.mime !== "image/png") return null;
    if (!isInt(o.byteSize) || o.byteSize <= 0 || !isInt(o.widthPx) || o.widthPx <= 0 || !isInt(o.heightPx) || o.heightPx <= 0) return null;
    if (!isInt(o.exifOrientation) || o.exifOrientation < 1 || o.exifOrientation > 8) return null;
    seen.add(o.handle);
    out.push({ handle: o.handle, uri: o.uri, mime: o.mime, byteSize: o.byteSize, widthPx: o.widthPx, heightPx: o.heightPx, exifOrientation: o.exifOrientation });
  }
  return out;
}

export function createIosVisionKitAdapter(options: IosAdapterOptions = {}): IosVisionKitAdapter {
  const loadNative = options.loadNative ?? loadExpoNativeModule;
  const now = options.now ?? (() => Date.now());
  const format: NativePageFormat = options.pageFormat ?? "jpeg";
  const tempMaxAgeMs = options.tempMaxAgeMs ?? TEMP_FILE_MAX_AGE_MS;

  let native: KiorlyDocumentScannerNative | undefined;
  const details = new Map<string, IosPageDetails>();

  /** First and only place the native module is looked up. Throws SCANNER_UNAVAILABLE when the binary does not contain it. */
  function getNative(): KiorlyDocumentScannerNative {
    if (native) return native;
    let m: KiorlyDocumentScannerNative;
    try { m = loadNative(); } catch { throw new CaptureError("SCANNER_UNAVAILABLE"); }
    native = m;
    // Backstop for files a crashed or backgrounded app left behind. Fire and forget: a failure here never blocks a scan.
    m.purgeStale(tempMaxAgeMs).catch(() => undefined);
    return m;
  }

  function forgetRequest(requestId: string): void {
    for (const [pageId, d] of details) if (d.requestId === requestId) details.delete(pageId);
  }

  async function releaseQuietly(requestId: string): Promise<void> {
    forgetRequest(requestId);
    if (!native) return;
    try { await native.release(requestId); } catch { /* best effort: purgeStale is the backstop */ }
  }

  const adapter: IosVisionKitAdapter = {
    manifest: IOS_MANIFEST,

    async detect(): Promise<CaptureCapabilities> {
      const base = { adapterId: "ios-visionkit" as const, multiPage: true, galleryImport: false, rawCamera: false, importFile: false, pdfOutput: false, onDeviceProcessing: true as const, needsNetworkForFirstUse: false };
      let cap;
      try { cap = await getNative().getCapability(); } catch {
        // The binary has no native module (Android, web, Expo Go, an older development client): say so, never pretend.
        return { ...base, multiPage: false, nativeScanner: "UNAVAILABLE", unavailableReason: "COMPONENT_MISSING" };
      }
      if (!cap.supported) {
        const reason = cap.reason === "SIMULATOR" ? "SIMULATOR" : cap.reason === "OS_TOO_OLD" ? "OS_TOO_OLD" : "NO_CAMERA";
        return { ...base, multiPage: false, nativeScanner: "UNAVAILABLE", unavailableReason: reason };
      }
      // maxPages is left undefined on purpose: VisionKit has no page limit option, so no native cap is claimed.
      return { ...base, nativeScanner: "AVAILABLE" };
    },

    async scan(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome> {
      // 1. Policy first. A clinical or delegated mode never reaches native code.
      try { assertEntryAllowed(req.mode, "NATIVE_SCANNER"); } catch (e) { return { status: "FAILED", error: e instanceof CaptureError ? e : new CaptureError("INTERNAL") }; }
      if (!REQUEST_ID.test(req.requestId) || !isInt(req.maxPages) || req.maxPages < 1) return fail("INTERNAL");
      if (signal?.aborted) return { status: "CANCELLED" };

      let n: KiorlyDocumentScannerNative;
      try { n = getNative(); } catch (e) { return { status: "FAILED", error: e instanceof CaptureError ? e : new CaptureError("SCANNER_UNAVAILABLE") }; }

      const onAbort = () => { n.cancel(req.requestId).catch(() => undefined); };
      signal?.addEventListener("abort", onAbort, { once: true });
      const started = now();
      let result: NativeScanResult;
      try {
        result = await n.scan(req.requestId, req.mode, req.maxPages, format);
      } catch {
        // The rejection text is never read: platform errors can carry file paths.
        await releaseQuietly(req.requestId);
        return signal?.aborted ? { status: "CANCELLED" } : fail("INTERNAL");
      } finally {
        signal?.removeEventListener("abort", onAbort);
      }

      if (typeof result !== "object" || result === null) { await releaseQuietly(req.requestId); return fail("INTERNAL"); }
      if (result.status === "CANCELLED") { await releaseQuietly(req.requestId); return { status: "CANCELLED" }; }
      if (result.status === "FAILED") {
        await releaseQuietly(req.requestId);
        return fail(typeof result.code === "string" && KNOWN_CODES.has(result.code) ? (result.code as CaptureErrorCode) : "INTERNAL");
      }
      if (result.status !== "COMPLETED") { await releaseQuietly(req.requestId); return fail("INTERNAL"); }

      const parsed = parsePages(result.pages);
      if (!parsed) { await releaseQuietly(req.requestId); return fail("INTERNAL"); }
      if (parsed.length > req.maxPages) { await releaseQuietly(req.requestId); return fail("PAGE_LIMIT_EXCEEDED"); }
      if (signal?.aborted) { await releaseQuietly(req.requestId); return { status: "CANCELLED" }; }

      const createdAtMs = now();
      const pages: CapturedPage[] = parsed.map((p) => {
        const file: TempFileRef = { handle: p.handle, uri: p.uri, createdAtMs, requestId: req.requestId, state: "CREATED" };
        details.set(p.handle, { requestId: req.requestId, exifOrientation: p.exifOrientation });
        return { pageId: p.handle, file, mime: p.mime, byteSize: p.byteSize, widthPx: p.widthPx, heightPx: p.heightPx, origin: "NATIVE_SCANNER" };
      });
      const bytes = parsed.reduce((a, p) => a + p.byteSize, 0);
      // VisionKit does not hand out the untouched camera frame, so no "before" size exists: before equals after, and the original is not retained.
      const metadata: ProcessingMetadata = {
        sdkVersion: SDK_VERSION, adapterId: "ios-visionkit", mode: req.mode, pageCount: pages.length,
        transforms: IOS_NATIVE_TRANSFORMS.map((t) => ({ op: t.op, by: t.by })),
        originalRetained: false, byteSizeBefore: bytes, byteSizeAfter: bytes, compressionProfile: "NONE",
        durationMs: Math.max(0, isInt(result.durationMs) && result.durationMs >= 0 ? result.durationMs : now() - started), onDevice: true,
      };
      // Quality is measured by the shared SDK (session quality model), not by this adapter.
      return { status: "COMPLETED", pages, quality: [], metadata };
    },

    async captureRaw(req: CaptureRequest): Promise<CaptureOutcome> {
      // Plain camera capture and file import are not part of this adapter (the native scanner is). The policy answer still comes first, then a
      // fallbackable error so the shared SDK moves to its own raw-camera or import path. `rawCamera` and `importFile` are reported false by detect().
      try { assertEntryAllowed(req.mode, "RAW_CAMERA"); } catch (e) { return { status: "FAILED", error: e instanceof CaptureError ? e : new CaptureError("INTERNAL") }; }
      return fail("SCANNER_UNAVAILABLE");
    },

    async importFiles(req: CaptureRequest): Promise<CaptureOutcome> {
      try { assertEntryAllowed(req.mode, "IMPORT"); } catch (e) { return { status: "FAILED", error: e instanceof CaptureError ? e : new CaptureError("INTERNAL") }; }
      return fail("SCANNER_UNAVAILABLE");
    },

    async release(requestId: string): Promise<void> {
      if (!REQUEST_ID.test(requestId)) return;
      await releaseQuietly(requestId);
    },

    async permissionStatus() {
      try { return (await getNative().getCapability()).cameraPermission; } catch { return "UNKNOWN"; }
    },

    async discardPage(ref: TempFileRef): Promise<void> {
      details.delete(ref.handle);
      if (!native || !REQUEST_ID.test(ref.requestId) || !HANDLE.test(ref.handle)) return;
      try { await native.discardPage(ref.requestId, ref.handle); } catch { /* idempotent and best effort */ }
    },

    pageDetails(pageId: string) { return details.get(pageId); },

    async purgeStale(): Promise<number> {
      try { return await getNative().purgeStale(tempMaxAgeMs); } catch { return 0; }
    },
  };
  return adapter;
}
