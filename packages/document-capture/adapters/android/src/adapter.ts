import {
  CaptureError, SDK_VERSION, assertEntryAllowed, combineQuality,
  type AdapterManifest, type CaptureAdapter, type CaptureCapabilities, type CaptureErrorCode, type CaptureMode, type CaptureOutcome, type CapturedPage, type CaptureRequest,
  type PageMime, type ProcessingMetadata, type TempFileRef, type TransformRecord,
} from "./contract";
import { MAX_PAGES, capabilitiesOf, percentOf, readinessOf, type Readiness } from "./availability";
import {
  COMPONENT_PROGRESS_EVENT, defaultNativeLoader, type KiorlyDocumentCaptureNative, type NativeCaptureResult, type NativeErrorCode, type NativeFile, type NativeLoader,
  type NativePermission, type NativeProbe, type ResultFormat, type ScannerMode,
} from "./native";
import { androidString, type AndroidStringKey } from "./strings";
import { assertTransformsAllowed, declaredTransforms, scannerModeFor } from "./scanner-mode";
import type { CaptureLocale } from "./contract";

export const ANDROID_MLKIT_MANIFEST: AdapterManifest = {
  id: "android-mlkit", platform: "android", vendor: "google", allowedFlavors: ["play-gms"], minOsVersion: "21",
};

export interface AndroidMlkitConfig {
  /** Test seam and DI. Default: the Expo native module, looked up on first use. */
  readonly nativeLoader?: NativeLoader;
  readonly clock?: () => number;
  /** Set to true only when the tracker records a physical-device run (DC-14). Until then the scanner is reported UNVERIFIED. */
  readonly deviceVerified?: boolean;
  /** Native output formats. Default JPEG only: the shared SDK assembles PDFs itself (and decides about recompression). */
  readonly resultFormats?: readonly ResultFormat[];
  /**
   * What to do when the first-use component is missing. ASK (default): fail with SCANNER_COMPONENT_DOWNLOAD_REQUIRED so the UI shows the consent step and
   * calls prepareScanner(). AUTO: download inside scan() (mobile data may be used: only for flows that already told the person).
   */
  readonly componentDownload?: "ASK" | "AUTO";
  /** Per-mode override. May only make the scanner LESS invasive than the default for the mode. */
  readonly scannerModes?: Readonly<Partial<Record<CaptureMode, ScannerMode>>>;
  /** Gallery import inside the Google scanner UI. Default true. */
  readonly galleryImport?: boolean;
}

export type ComponentState = { readonly state: "PENDING" | "DOWNLOADING" | "INSTALLING" | "COMPLETED" | "FAILED" | "CANCELED" | "ALREADY_INSTALLED" | "UNKNOWN"; readonly percent?: number };
export type PrepareResult = { readonly ok: true; readonly state: ComponentState["state"] } | { readonly ok: false; readonly state: ComponentState["state"]; readonly offlineLikely: boolean };

const MIME_OK: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "application/pdf", "application/dicom", "application/octet-stream"]);

/** Which file types a mode may import (documents: images and PDF; DICOM originals: DICOM only, never converted). */
export function importMimeTypesFor(mode: CaptureMode): readonly string[] {
  return mode === "DICOM_ORIGINAL" ? ["application/dicom", "application/octet-stream"] : ["image/jpeg", "image/png", "application/pdf"];
}

const ERROR_MAP: Readonly<Record<NativeErrorCode, CaptureErrorCode>> = {
  UNSUPPORTED: "DEVICE_UNSUPPORTED",
  PLAY_SERVICES_UNAVAILABLE: "SCANNER_UNAVAILABLE",
  COMPONENT_UNAVAILABLE: "SCANNER_COMPONENT_DOWNLOAD_REQUIRED",
  NETWORK: "SCANNER_COMPONENT_DOWNLOAD_REQUIRED",
  NO_ACTIVITY: "SCANNER_UNAVAILABLE",
  NO_CAMERA_APP: "SCANNER_UNAVAILABLE",
  STORAGE_FULL: "STORAGE_FULL",
  PERMISSION_DENIED: "PERMISSION_DENIED",
  PAGE_LIMIT_EXCEEDED: "PAGE_LIMIT_EXCEEDED",
  MIME_NOT_ALLOWED: "MIME_NOT_ALLOWED",
  INTERNAL: "INTERNAL",
};

const UNAVAILABLE_ERROR: Readonly<Record<NonNullable<CaptureCapabilities["unavailableReason"]>, CaptureErrorCode>> = {
  LOW_MEMORY: "DEVICE_UNSUPPORTED", OS_TOO_OLD: "DEVICE_UNSUPPORTED", NO_CAMERA: "SCANNER_UNAVAILABLE", SIMULATOR: "SCANNER_UNAVAILABLE",
  COMPONENT_MISSING: "SCANNER_UNAVAILABLE", NOT_IMPLEMENTED: "SCANNER_UNAVAILABLE",
};

const failed = (code: CaptureErrorCode): CaptureOutcome => ({ status: "FAILED", error: new CaptureError(code) });
const toError = (e: unknown): CaptureError => (e instanceof CaptureError ? e : new CaptureError("INTERNAL"));

/** A returned URI must be a file inside this request's app-private temp directory. Anything else is refused and released. */
export function isPrivateTempUri(uri: string, requestId: string): boolean {
  return uri.startsWith("file://") && !uri.includes("..") && uri.includes(`/kiorly-document-capture/${requestId}/`);
}

export class AndroidMlkitAdapter implements CaptureAdapter {
  readonly manifest = ANDROID_MLKIT_MANIFEST;
  private native: KiorlyDocumentCaptureNative | null = null;
  private readonly active = new Set<string>();
  private readonly listeners = new Set<(s: ComponentState) => void>();
  private readonly cfg: Required<Pick<AndroidMlkitConfig, "deviceVerified" | "componentDownload" | "galleryImport">> & AndroidMlkitConfig;

  constructor(config: AndroidMlkitConfig = {}) {
    this.cfg = { deviceVerified: false, componentDownload: "ASK", galleryImport: true, ...config };
  }

  /** The native module is looked up here, on first use, never at construction or import. */
  private bridge(): KiorlyDocumentCaptureNative {
    if (!this.native) this.native = (this.cfg.nativeLoader ?? defaultNativeLoader)();
    return this.native;
  }
  private now(): number { return (this.cfg.clock ?? Date.now)(); }

  private async probe(): Promise<NativeProbe | null> {
    try { return await this.bridge().probe(); } catch { return null; }
  }

  async detect(): Promise<CaptureCapabilities> {
    return capabilitiesOf(await this.probe(), { deviceVerified: this.cfg.deviceVerified, galleryImport: this.cfg.galleryImport });
  }

  /** Observe first-use download progress. Returns an unsubscribe function. The state carries no document data. */
  onComponentState(listener: (s: ComponentState) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private emit(s: ComponentState): void { for (const l of [...this.listeners]) { try { l(s); } catch { /* a listener must not break the capture */ } } }

  /**
   * Explicit, consented first-use download with progress (urgent install: may use mobile data). The UI shows
   * documentCapture.android.download.* strings around it. On failure `offlineLikely` tells the UI to offer gallery or file import.
   */
  async prepareScanner(requestId: string, signal?: AbortSignal): Promise<PrepareResult> {
    const sub = this.bridge().addListener(COMPONENT_PROGRESS_EVENT, (e) => {
      if (e.requestId === requestId) this.emit({ state: e.state, percent: percentOf(e.bytesDownloaded, e.totalBytes) });
    });
    try {
      if (signal?.aborted) return { ok: false, state: "CANCELED", offlineLikely: false };
      const r = await this.bridge().installComponent(requestId);
      this.emit({ state: r.state });
      return r.state === "COMPLETED" || r.state === "ALREADY_INSTALLED" ? { ok: true, state: r.state } : { ok: false, state: r.state, offlineLikely: r.state === "FAILED" };
    } catch {
      this.emit({ state: "FAILED" });
      return { ok: false, state: "FAILED", offlineLikely: true };
    } finally { sub.remove(); }
  }

  /** Background install (Play services chooses the time, normally idle and Wi-Fi). Call from a screen that is about to need the scanner, never at app start. */
  async prefetchScanner(): Promise<boolean> {
    try { return await this.bridge().deferComponentInstall(); } catch { return false; }
  }

  async cameraPermission(): Promise<NativePermission> { return this.bridge().cameraPermission(); }
  async requestCameraPermission(): Promise<NativePermission> { return this.bridge().requestCameraPermission(); }
  /** Localised wording for the permission and download steps. */
  text(locale: CaptureLocale, key: AndroidStringKey, vars?: Record<string, string | number>): string { return androidString(locale, key, vars); }

  /* ------------------------------------------------------------------ native scanner */

  async scan(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome> {
    const started = this.now();
    try {
      assertEntryAllowed(req.mode, "NATIVE_SCANNER");
      const scannerMode = scannerModeFor(req.mode, this.cfg.scannerModes?.[req.mode]);
      const formats: ResultFormat[] = [...(this.cfg.resultFormats ?? ["JPEG"])];
      const limit = Math.floor(req.maxPages);
      if (!Number.isFinite(limit) || limit < 1) return failed("INTERNAL");
      const pageLimit = Math.min(limit, MAX_PAGES);
      if (signal?.aborted) return { status: "CANCELLED" };

      const probe = await this.probe();
      if (!probe) return failed("SCANNER_UNAVAILABLE");
      const r: Readiness = readinessOf(probe);
      if (r.kind === "UNAVAILABLE") return failed(UNAVAILABLE_ERROR[r.reason]);
      if (r.kind === "NEEDS_DOWNLOAD") {
        if (this.cfg.componentDownload !== "AUTO") return failed("SCANNER_COMPONENT_DOWNLOAD_REQUIRED");
        const prep = await this.prepareScanner(req.requestId, signal);
        if (signal?.aborted) return { status: "CANCELLED" };
        if (!prep.ok) return failed("SCANNER_COMPONENT_DOWNLOAD_REQUIRED");
      }

      this.active.add(req.requestId);
      const res = await this.bridge().scan(req.requestId, pageLimit, req.allowGalleryImport && this.cfg.galleryImport, scannerMode, formats);
      if (signal?.aborted) { await this.release(req.requestId); return { status: "CANCELLED" }; }
      return await this.finish(req, res, "NATIVE_SCANNER", declaredTransforms(scannerMode, formats.includes("PDF")), pageLimit, started);
    } catch (e) {
      await this.release(req.requestId).catch(() => undefined);
      return { status: "FAILED", error: toError(e) };
    }
  }

  /* ------------------------------------------------------------------ raw camera and import (no scanner processing, no transformations) */

  async captureRaw(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome> {
    const started = this.now();
    try {
      assertEntryAllowed(req.mode, "RAW_CAMERA");
      if (signal?.aborted) return { status: "CANCELLED" };
      let perm = await this.bridge().cameraPermission();
      if (!perm.granted) perm = await this.bridge().requestCameraPermission();
      if (!perm.granted) return failed(perm.canAskAgain ? "PERMISSION_DENIED" : "PERMISSION_BLOCKED");
      this.active.add(req.requestId);
      const res = await this.bridge().captureRaw(req.requestId);
      if (signal?.aborted) { await this.release(req.requestId); return { status: "CANCELLED" }; }
      return await this.finish(req, res, "RAW_CAMERA", [], 1, started);
    } catch (e) {
      await this.release(req.requestId).catch(() => undefined);
      return { status: "FAILED", error: toError(e) };
    }
  }

  async importFiles(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome> {
    const started = this.now();
    try {
      assertEntryAllowed(req.mode, "IMPORT");
      if (signal?.aborted) return { status: "CANCELLED" };
      const limit = Math.min(Math.max(1, Math.floor(req.maxPages)), MAX_PAGES);
      this.active.add(req.requestId);
      const res = await this.bridge().importFiles(req.requestId, limit, importMimeTypesFor(req.mode));
      if (signal?.aborted) { await this.release(req.requestId); return { status: "CANCELLED" }; }
      return await this.finish(req, res, "IMPORT", [], limit, started);
    } catch (e) {
      await this.release(req.requestId).catch(() => undefined);
      return { status: "FAILED", error: toError(e) };
    }
  }

  /* ------------------------------------------------------------------ outcome building */

  private async finish(req: CaptureRequest, res: NativeCaptureResult, origin: CapturedPage["origin"], ops: ReturnType<typeof declaredTransforms>, pageLimit: number, startedMs: number): Promise<CaptureOutcome> {
    if (res.status === "CANCELLED") { await this.release(req.requestId); return { status: "CANCELLED" }; }
    if (res.status === "FAILED") { await this.release(req.requestId); return failed(ERROR_MAP[res.errorCode ?? "INTERNAL"] ?? "INTERNAL"); }

    const files: NativeFile[] = [...res.pages, ...(res.pdf ? [res.pdf] : [])];
    const bad = (code: CaptureErrorCode) => this.release(req.requestId).then(() => failed(code));
    if (files.length === 0) return bad("INTERNAL");
    if (res.pages.length > pageLimit) return bad("PAGE_LIMIT_EXCEEDED");
    for (const f of files) {
      if (!isPrivateTempUri(f.uri, req.requestId)) return bad("INTERNAL"); // never accept a file outside app-private temp storage
      if (!MIME_OK.has(f.mime)) return bad("MIME_NOT_ALLOWED");
      if (!(f.byteSize > 0)) return bad("TEMP_FILE_MISSING");
    }
    assertTransformsAllowed(req.mode, ops); // defence in depth: a scanner path for a non-document mode would have thrown above already

    const created = this.now();
    const pages: CapturedPage[] = files.map((f, i) => {
      const pageId = `${req.requestId}-p${i + 1}`;
      const file: TempFileRef = { handle: pageId, uri: f.uri, createdAtMs: created, requestId: req.requestId, state: "CREATED" };
      return { pageId, file, mime: f.mime as PageMime, byteSize: f.byteSize, ...(f.widthPx ? { widthPx: f.widthPx } : {}), ...(f.heightPx ? { heightPx: f.heightPx } : {}), origin };
    });
    const total = files.reduce((n, f) => n + f.byteSize, 0);
    const transforms: TransformRecord[] = ops.map((op) => ({ op, by: "NATIVE_SCANNER" as const }));
    const metadata: ProcessingMetadata = {
      sdkVersion: SDK_VERSION, adapterId: "android-mlkit", mode: req.mode, pageCount: res.pages.length || files.length, transforms,
      // The Google scanner returns only the processed pages: no untouched original is available. Raw camera and import ARE the original bytes.
      originalRetained: origin !== "NATIVE_SCANNER",
      // The size before native processing is not observable; both numbers are the size of what the adapter returned. No recompression happens here.
      byteSizeBefore: total, byteSizeAfter: total, compressionProfile: "NONE", durationMs: Math.max(0, this.now() - startedMs), onDevice: true,
    };
    // The adapter measures no quality (the scanner's own UI guides the person): UNSUPPORTED, never ACCEPTABLE. DC-05/DC-06 own the measured checks.
    return { status: "COMPLETED", pages, quality: pages.map((p) => combineQuality(p.pageId, [])), metadata };
  }

  /* ------------------------------------------------------------------ temp-file cleanup hooks */

  /** Deletes every temp file of the request. Idempotent. Does nothing (and does not load the native module) when this adapter never started a request. */
  async release(requestId: string): Promise<void> {
    if (!this.native) return;
    this.active.delete(requestId);
    try { await this.native.release(requestId); } catch { /* idempotent: a missing directory or a lost module is not an error */ }
  }

  /** Releases every request this adapter started. Call on screen close and on app background. */
  async releaseAll(): Promise<void> { for (const id of [...this.active]) await this.release(id); }

  /** Deletes request directories older than maxAgeMs (default 15 minutes, TEMP_FILE_MAX_AGE_MS). Call before a capture and after the app returns from background. Never loads the module if unused. */
  async sweepExpired(maxAgeMs = 15 * 60 * 1000): Promise<number> {
    if (!this.native) return 0;
    try { return await this.native.sweep(maxAgeMs); } catch { return 0; }
  }
}

export function createAndroidMlkitAdapter(config: AndroidMlkitConfig = {}): AndroidMlkitAdapter { return new AndroidMlkitAdapter(config); }
