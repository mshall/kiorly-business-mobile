import { CaptureError } from "../errors";
import { MODE_POLICIES, type CaptureMode } from "../modes";
import { assertEntryAllowed } from "../policy";
import { toCaptureError } from "../runtime/errors";
import type { WebFileLike, WebHost } from "./web-adapter";

/**
 * Live camera for desktop browsers (getUserMedia). Added in 0.3.0 so a web screen can replace its own camera code without losing the webcam path:
 * browsers that honour the `capture` attribute (phones) keep using the OS camera through the file input, everything else gets this.
 *
 * Rules this module enforces (each has a test):
 * - The camera is asked for only when `start()` is called (the screen shows its own explanation first), never audio, one prompt per refusal.
 * - The stream is stopped on every exit: shoot (the indicator goes off while the person reviews), confirm, cancel, failure, abort, unmount. A stream that
 *   arrives after cancel is stopped at once.
 * - The still stays in memory (and as one preview object URL) until the person confirms it. Nothing is handed to the caller, the session or a store before that.
 * - Nothing is transformed: no crop, resize, rotate or enhancement. The still is what the camera produced (the browser photo API when present, else one frame
 *   at the camera's own size). Clinical-original modes encode a frame at quality 1; paper-document modes at 0.97 (what the Clinic camera used before).
 * - Modes that forbid the raw camera or delegate capture never open the camera.
 * The browser is injected through structural types (no DOM lib), so the module is testable without a browser. File names are never read.
 */
export interface TrackLike { stop(): void }
export interface StreamLike { getTracks(): readonly TrackLike[]; getVideoTracks(): readonly TrackLike[] }
export interface VideoLike { srcObject: StreamLike | null; readonly videoWidth: number; readonly videoHeight: number; play(): Promise<void> }
export interface CanvasContextLike { drawImage(video: VideoLike, x: number, y: number, w: number, h: number): void; imageSmoothingEnabled?: boolean; imageSmoothingQuality?: string }
export interface CanvasLike { width: number; height: number; getContext(kind: "2d"): CanvasContextLike | null; toBlob(cb: (b: WebFileLike | null) => void, type: string, quality?: number): void }
export interface PhotoCapabilitiesLike { readonly imageWidth?: { readonly max?: number }; readonly imageHeight?: { readonly max?: number } }
export interface ImageCaptureLike { getPhotoCapabilities(): Promise<PhotoCapabilitiesLike>; takePhoto(settings?: { imageWidth?: number; imageHeight?: number }): Promise<WebFileLike> }

export interface LiveCameraEnv {
  readonly mediaDevices?: { getUserMedia(constraints: { video: unknown; audio: false }): Promise<StreamLike> };
  readonly ImageCapture?: new (track: TrackLike) => ImageCaptureLike;
  createCanvas(): CanvasLike;
}

export type LiveCameraState = "IDLE" | "REQUESTING" | "LIVE" | "REVIEW" | "DONE" | "CANCELLED" | "FAILED";
export interface LiveCameraSnapshot { readonly state: LiveCameraState; readonly error: CaptureError | null; /** object URL of the held still, only in REVIEW */ readonly previewUrl: string | null }

/** Constraint sets tried in order (highest resolution first); the last one accepts any camera. */
const VIDEO_CONSTRAINTS: readonly unknown[] = [
  { facingMode: { ideal: "environment" }, width: { ideal: 4096, min: 1920 }, height: { ideal: 3072, min: 1080 } },
  { facingMode: { ideal: "environment" }, width: { ideal: 3840, min: 1280 }, height: { ideal: 2160, min: 720 } },
  { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  { facingMode: { ideal: "environment" } },
  true,
];
const MAX_PHOTO_W = 4096, MAX_PHOTO_H = 3072;
export const DOCUMENT_FRAME_QUALITY = 0.97;
export const ORIGINAL_FRAME_QUALITY = 1;

function errorName(e: unknown): string { return typeof e === "object" && e !== null && typeof (e as { name?: unknown }).name === "string" ? (e as { name: string }).name : ""; }
function mapCameraError(e: unknown): CaptureError {
  if (e instanceof CaptureError) return e;
  const n = errorName(e);
  if (n === "NotAllowedError" || n === "PermissionDeniedError" || n === "SecurityError") return new CaptureError("PERMISSION_DENIED");
  if (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "NotReadableError" || n === "TrackStartError" || n === "OverconstrainedError" || n === "AbortError") return new CaptureError("DEVICE_UNSUPPORTED");
  return new CaptureError("INTERNAL");
}

export interface LiveCameraOptions { readonly env: LiveCameraEnv; readonly host: Pick<WebHost, "createObjectUrl" | "revokeObjectUrl">; readonly mode: CaptureMode }

export class LiveCameraController {
  private snap: LiveCameraSnapshot = { state: "IDLE", error: null, previewUrl: null };
  private stream: StreamLike | null = null;
  private video: VideoLike | null = null;
  private still: WebFileLike | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly done: Promise<WebFileLike | null>;
  private resolve!: (f: WebFileLike | null) => void;
  private reject!: (e: CaptureError) => void;
  private generation = 0;

  constructor(private readonly o: LiveCameraOptions) {
    this.done = new Promise((res, rej) => { this.resolve = res; this.reject = rej; });
    this.done.catch(() => undefined); // a failure is read through result() or the snapshot; never an unhandled rejection
  }

  getSnapshot(): LiveCameraSnapshot { return this.snap; }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  /** Resolves with the confirmed still, or null when cancelled; rejects with a CaptureError when the camera failed. */
  result(): Promise<WebFileLike | null> { return this.done; }

  private set(next: Partial<LiveCameraSnapshot>): void { this.snap = { ...this.snap, ...next }; for (const l of [...this.listeners]) l(); }
  private get terminal(): boolean { return this.snap.state === "DONE" || this.snap.state === "CANCELLED" || this.snap.state === "FAILED"; }

  /** Binds (or unbinds with null) the video element that shows the live picture. Safe before or after the stream opens. */
  attach(video: VideoLike | null): void {
    this.video = video;
    this.show();
  }
  private show(): void {
    const v = this.video, s = this.stream;
    if (!v || !s || this.snap.state !== "LIVE") return;
    v.srcObject = s;
    void v.play().catch(() => undefined);
  }

  private stopStream(): void {
    const s = this.stream; this.stream = null;
    for (const t of s?.getTracks() ?? []) t.stop();
    if (this.video) this.video.srcObject = null;
  }
  private dropStill(): void {
    this.still = null;
    if (this.snap.previewUrl) this.o.host.revokeObjectUrl(this.snap.previewUrl);
  }

  /** Asks for the camera. The person's permission prompt appears here, not before. */
  async start(): Promise<void> {
    if (this.snap.state !== "IDLE") return;
    try { assertEntryAllowed(this.o.mode, "RAW_CAMERA"); } catch (e) { this.fail(toCaptureError(e)); return; }
    await this.open();
  }

  private async open(): Promise<void> {
    const gen = ++this.generation;
    this.set({ state: "REQUESTING", error: null });
    const md = this.o.env.mediaDevices;
    if (!md || typeof md.getUserMedia !== "function") { this.fail(new CaptureError("DEVICE_UNSUPPORTED")); return; }
    let stream: StreamLike | null = null; let last: unknown;
    for (const video of VIDEO_CONSTRAINTS) {
      try { stream = await md.getUserMedia({ video, audio: false }); break; } catch (e) {
        last = e;
        if (mapCameraError(e).code === "PERMISSION_DENIED") break; // one prompt per refusal
      }
    }
    if (gen !== this.generation || this.snap.state !== "REQUESTING") { for (const t of stream?.getTracks() ?? []) t.stop(); return; } // cancelled while the prompt was open
    if (!stream) { this.fail(mapCameraError(last)); return; }
    this.stream = stream;
    this.set({ state: "LIVE" });
    this.show();
  }

  /** Takes the still and shows it for review. The camera is stopped; nothing leaves this object until confirm(). */
  async shoot(): Promise<void> {
    if (this.snap.state !== "LIVE" || !this.stream) return;
    const gen = this.generation;
    try {
      const file = await this.takeStill(this.stream);
      if (gen !== this.generation || this.snap.state !== "LIVE") return; // cancelled while the photo was being taken
      if (!file || file.size <= 0) throw new CaptureError("TEMP_FILE_MISSING");
      this.stopStream();
      this.still = file;
      this.set({ state: "REVIEW", previewUrl: this.o.host.createObjectUrl(file) });
    } catch (e) { if (this.snap.state === "LIVE") this.fail(mapCameraError(e)); }
  }

  private async takeStill(stream: StreamLike): Promise<WebFileLike | null> {
    const track = stream.getVideoTracks()[0];
    const IC = this.o.env.ImageCapture;
    if (track && IC) {
      try {
        const ic = new IC(track); const caps = await ic.getPhotoCapabilities(); const settings: { imageWidth?: number; imageHeight?: number } = {};
        if (caps.imageWidth?.max && caps.imageHeight?.max) { settings.imageWidth = Math.min(caps.imageWidth.max, MAX_PHOTO_W); settings.imageHeight = Math.min(caps.imageHeight.max, MAX_PHOTO_H); }
        const blob = await ic.takePhoto(settings);
        if (blob && blob.size > 0) return blob;
      } catch { /* fall back to a frame */ }
    }
    const v = this.video;
    if (!v || !v.videoWidth || !v.videoHeight) throw new CaptureError("TEMP_FILE_MISSING");
    const canvas = this.o.env.createCanvas(); canvas.width = v.videoWidth; canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new CaptureError("DEVICE_UNSUPPORTED");
    ctx.drawImage(v, 0, 0, v.videoWidth, v.videoHeight);
    const quality = MODE_POLICIES[this.o.mode].transformsAllowed ? DOCUMENT_FRAME_QUALITY : ORIGINAL_FRAME_QUALITY;
    return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  }

  /** Discards the still and opens the camera again. */
  async retake(): Promise<void> {
    if (this.snap.state !== "REVIEW") return;
    this.dropStill(); this.set({ previewUrl: null });
    await this.open();
  }

  /** The only hand-off: returns the held still once, ends the session and revokes the preview. */
  confirm(): WebFileLike | null {
    if (this.snap.state !== "REVIEW" || !this.still) return null;
    const f = this.still; this.dropStill(); this.stopStream();
    this.set({ state: "DONE", previewUrl: null });
    this.resolve(f);
    return f;
  }

  /** Ends the session from any state: stream stopped, still dropped, preview revoked. Idempotent. */
  cancel(): void {
    if (this.terminal) return;
    this.generation++;
    this.stopStream(); this.dropStill();
    this.set({ state: "CANCELLED", previewUrl: null });
    this.resolve(null);
  }

  private fail(error: CaptureError): void {
    if (this.terminal) return;
    this.generation++;
    this.stopStream(); this.dropStill();
    this.set({ state: "FAILED", error, previewUrl: null });
    this.reject(error);
  }
}

/** What the web adapter needs from a live camera. `run` shows the camera through the screen and resolves with the confirmed still, or null on cancel. */
export interface LiveCameraPort {
  /** true when this browser exposes a camera API. Never guessed. */
  readonly available: boolean;
  run(req: { readonly mode: CaptureMode }, signal?: AbortSignal): Promise<WebFileLike | null>;
}

export interface LiveCameraPortOptions {
  readonly env: LiveCameraEnv;
  readonly host: Pick<WebHost, "createObjectUrl" | "revokeObjectUrl">;
  /**
   * The screen's hook: show the viewfinder for this controller (subscribe, attach the video element, render Take / Use / Retake / Cancel). Called before the
   * camera is requested, so the screen can explain the permission first. The port starts the camera, waits for the person and always stops the stream.
   */
  readonly present: (controller: LiveCameraController) => void;
}

export function createLiveCameraPort(o: LiveCameraPortOptions): LiveCameraPort {
  return {
    available: typeof o.env.mediaDevices?.getUserMedia === "function",
    async run(req, signal) {
      const c = new LiveCameraController({ env: o.env, host: o.host, mode: req.mode });
      const onAbort = () => c.cancel();
      if (signal?.aborted) { c.cancel(); return null; }
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        o.present(c);
        void c.start();
        return await c.result();
      } finally { signal?.removeEventListener("abort", onAbort); c.cancel(); }
    },
  };
}
