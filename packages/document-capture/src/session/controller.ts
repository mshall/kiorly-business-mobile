import { CaptureError } from "../errors";
import { SDK_VERSION } from "../index";
import type { EntryPath } from "../policy";
import { effectiveMaxPages, runEntryPlan, type AdapterSelection, type EntryPlan, type EntryStep } from "../runtime/capability";
import { toStructured } from "../runtime/errors";
import { byteSizeBucket } from "../metadata";
import type { CaptureMetrics } from "../runtime/metrics";
import { systemClock, type Clock, type TempFileStore } from "../runtime/ports";
import { canMoveTemp } from "../tempfiles";
import type { CapturedPage, CaptureRequest, TempFileRef } from "../types";
import { prepareUpload, type PreparedUpload } from "../upload/prepare";
import { runUpload, type RunOptions, type UploadResult, type UploadTarget } from "../upload/runner";
import type { CropQuad, EditApplier } from "./edits";
import { assessPageQuality, type QualityAssessment, type QualityLimits, type QualityMeasurements, type QualityThresholds } from "./quality-model";
import { initialSession, isTerminal, reduceSession, type SessionAction, type SessionEffect, type SessionOptions, type SessionState } from "./session";

export interface QualityConfig {
  readonly thresholds?: QualityThresholds;
  readonly limits?: QualityLimits;
  /** Optional measuring module (blur, glare, skew...). Absent means every image check reports not measured. */
  readonly measure?: (page: CapturedPage) => Promise<QualityMeasurements | undefined>;
}

export interface ControllerConfig {
  readonly request: CaptureRequest;
  readonly selection: Pick<AdapterSelection, "adapter" | "capabilities" | "plan">;
  readonly store: TempFileStore;
  readonly clock?: Clock;
  readonly metrics?: CaptureMetrics;
  readonly quality?: QualityConfig;
  readonly options?: Partial<SessionOptions>;
  readonly editApplier?: EditApplier;
  readonly chunkBytes?: number;
}

type Listener = (s: SessionState) => void;

/**
 * Runs one capture session: owns the state machine, the adapter calls, quality assessment, upload preparation and the temp-file lifecycle.
 * Invalid operations throw a CaptureError and change nothing. Runtime failures (adapter, storage, network) never throw out of the async flows: they land
 * in `state.error` as a structured error. Every terminal phase, and `dispose()` (screen close), deletes every temp file of the request and releases the adapter.
 */
export class CaptureSessionController {
  private state: SessionState;
  private readonly listeners = new Set<Listener>();
  private readonly files = new Map<string, TempFileRef>();
  private abort?: AbortController;
  private prepared?: PreparedUpload;
  private effects: Promise<void> = Promise.resolve();
  private readonly clock: Clock;
  private readonly plan: EntryPlan;
  private lastRemaining: readonly EntryStep[] = [];
  private disposed = false;
  /** One request id per capture call (the session id plus a counter), so releasing a failed attempt never touches pages already accepted. */
  private readonly captureIds: string[] = [];

  constructor(private readonly cfg: ControllerConfig) {
    this.clock = cfg.clock ?? systemClock;
    this.plan = cfg.selection.plan;
    this.state = initialSession({ requestId: cfg.request.requestId, mode: cfg.request.mode, maxPages: effectiveMaxPages(cfg.request.maxPages, cfg.selection.capabilities), options: cfg.options });
  }

  getState = (): SessionState => this.state;
  subscribe = (l: Listener): (() => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  /** Entry paths the plan offers and that were not tried yet after the last failure (for example file import after a camera permission refusal). */
  getRemainingSteps = (): readonly EntryStep[] => this.lastRemaining;
  get editsAvailable(): boolean { return this.cfg.editApplier !== undefined; }
  /** true after `dispose()`: the controller is finished and a screen needs a new one (React StrictMode runs an effect cleanup on a live screen in development). */
  get isDisposed(): boolean { return this.disposed; }

  /* ------------------------------------------------------------ capture */

  /** Starts a capture (add a page or the first pages). `path` forces one entry path from the plan. */
  async capture(opts: { path?: EntryPath } = {}): Promise<void> {
    this.dispatch({ type: "BEGIN_CAPTURE" });
    await this.runCapture(this.state.maxPages - this.state.pages.length, opts.path);
  }

  async retake(pageId: string, opts: { path?: EntryPath } = {}): Promise<void> {
    this.dispatch({ type: "BEGIN_RETAKE", pageId });
    this.cfg.metrics?.emit("page_retaken", { mode: this.state.mode });
    await this.runCapture(1, opts.path);
  }

  private async runCapture(maxPages: number, only?: EntryPath): Promise<void> {
    const { adapter, capabilities } = this.cfg.selection;
    const steps = only ? this.plan.steps.filter((s) => s.path === only) : this.plan.steps;
    if (steps.length === 0) { this.dispatch({ type: "CAPTURE_FAILED", error: toStructured(new CaptureError("SCANNER_UNAVAILABLE"), "CAPTURE") }); return; }
    const ac = new AbortController(); this.abort = ac;
    const captureId = `${this.cfg.request.requestId}.${this.captureIds.length + 1}`;
    this.captureIds.push(captureId);
    const req: CaptureRequest = { ...this.cfg.request, requestId: captureId, maxPages: Math.max(1, maxPages) };
    const m = this.cfg.metrics; const t0 = this.clock.now();
    m?.emit("capture_started", { mode: req.mode, adapterId: adapter.manifest.id });
    const res = await runEntryPlan(adapter, capabilities, { steps, skipped: this.plan.skipped }, req, { signal: ac.signal, metrics: m });
    this.lastRemaining = res.remaining;
    if (this.abort === ac) this.abort = undefined;
    const incoming = res.outcome.status === "COMPLETED" ? res.outcome.pages : [];
    if (isTerminal(this.state.phase)) { for (const f of incoming) this.track(f.file); await this.deleteAll(); return; } // cancelled while the adapter was working
    switch (res.outcome.status) {
      case "CANCELLED": m?.emit("capture_cancelled", { mode: req.mode }); this.dispatch({ type: "CAPTURE_CANCELLED" }); return;
      case "FAILED": m?.emit("capture_failed", { mode: req.mode, errorCode: res.outcome.error.code, durationMs: this.clock.now() - t0 }); this.dispatch({ type: "CAPTURE_FAILED", error: toStructured(res.outcome.error, "CAPTURE") }); return;
      case "COMPLETED": {
        for (const p of incoming) this.track(p.file);
        const assessments = await this.assess(incoming);
        try { this.dispatch({ type: "PAGES_CAPTURED", pages: incoming, assessments }); }
        catch (e) { // the reducer refused (page limit): the new files must not be left behind
          for (const p of incoming) await this.deleteFile(p.file);
          this.dispatch({ type: "CAPTURE_FAILED", error: toStructured(e, "CAPTURE") });
          return;
        }
        m?.emit("capture_completed", { mode: req.mode, adapterId: adapter.manifest.id, pageCount: incoming.length, durationMs: this.clock.now() - t0 });
        for (const a of assessments) m?.emit("quality_shown", { mode: req.mode, qualityState: a.state });
        await this.effects; // a replaced page's file is gone before the call returns
        return;
      }
    }
  }

  private async assess(pages: readonly CapturedPage[]): Promise<QualityAssessment[]> {
    const q = this.cfg.quality;
    const out: QualityAssessment[] = [];
    for (const p of pages) {
      let measurements: QualityMeasurements | undefined;
      try { measurements = await q?.measure?.(p); } catch { measurements = undefined; }
      out.push(assessPageQuality({ pageId: p.pageId, mode: this.state.mode, mime: p.mime, byteSize: p.byteSize, measurements: { shortSidePx: p.widthPx && p.heightPx ? Math.min(p.widthPx, p.heightPx) : undefined, ...measurements }, thresholds: q?.thresholds, limits: q?.limits }));
    }
    return out;
  }

  /* ------------------------------------------------------------ page operations (throw CaptureError when invalid) */

  deletePage(pageId: string): void { this.dispatch({ type: "DELETE_PAGE", pageId }); this.cfg.metrics?.emit("page_deleted", { mode: this.state.mode }); }
  reorder(pageId: string, toIndex: number): void { this.dispatch({ type: "REORDER", pageId, toIndex }); this.cfg.metrics?.emit("page_reordered", { mode: this.state.mode }); }
  rotate(pageId: string, turns: number): void { this.requireEdits(); this.dispatch({ type: "ROTATE", pageId, turns }); }
  setCrop(pageId: string, crop: CropQuad | null): void { this.requireEdits(); this.dispatch({ type: "SET_CROP", pageId, crop }); }
  overrideQuality(pageId: string): void { this.dispatch({ type: "OVERRIDE_QUALITY", pageId }); }
  private requireEdits(): void { if (!this.cfg.editApplier) throw new CaptureError("DEVICE_UNSUPPORTED"); }

  /* ------------------------------------------------------------ prepare, upload, finish */

  /** Review is done: build the delivery copies. Returns undefined when preparation failed (see `state.error`; the session is back in REVIEW). */
  async confirm(): Promise<PreparedUpload | undefined> {
    this.dispatch({ type: "CONFIRM" });
    try {
      const prep = await prepareUpload({ requestId: this.state.requestId, mode: this.state.mode, adapterId: this.cfg.selection.adapter.manifest.id, pages: this.state.pages },
        { store: this.cfg.store, clock: this.clock, sdkVersion: SDK_VERSION, chunkBytes: this.cfg.chunkBytes, editApplier: this.cfg.editApplier });
      for (const f of prep.deliveryFiles) this.track(f);
      this.prepared = prep;
      for (const h of [...this.files.keys()]) this.mark(h, "IN_USE");
      this.dispatch({ type: "PREPARED", supersededFiles: prep.supersededFiles });
      await this.effects; // superseded originals are deleted before the call returns
      this.cfg.metrics?.emit("upload_prepared", { mode: this.state.mode, pageCount: prep.parts.length, byteSizeBucket: byteSizeBucket(prep.metadata.byteSizeAfter), compressionProfile: prep.metadata.compressionProfile });
      return prep;
    } catch (e) {
      this.dispatch({ type: "PREPARE_FAILED", error: toStructured(e, "PREPARE"), createdFiles: [] });
      return undefined;
    }
  }

  /** Sends the prepared upload through the app's target. A retryable failure leaves the session READY so the call can be repeated and resumes. */
  async upload(target: UploadTarget, opts: RunOptions = {}): Promise<UploadResult> {
    const prep = this.prepared;
    if (!prep || this.state.phase !== "READY") throw new CaptureError("INTERNAL");
    this.dispatch({ type: "UPLOAD_STARTED" });
    const ac = new AbortController(); this.abort = ac;
    const signal = opts.signal ? anySignal(opts.signal, ac.signal) : ac.signal;
    const res = await runUpload(prep, this.cfg.store, target, { ...opts, signal });
    if (this.abort === ac) this.abort = undefined;
    const m = this.cfg.metrics;
    if (isTerminal(this.state.phase)) return res; // cancelled while uploading: already cleaned up
    if (res.status === "DONE") {
      for (const h of [...this.files.keys()]) this.mark(h, "UPLOADED");
      this.dispatch({ type: "UPLOAD_DONE" });
      m?.emit("upload_completed", { mode: this.state.mode, pageCount: prep.parts.length, byteSizeBucket: byteSizeBucket(prep.metadata.byteSizeAfter) });
    } else if (res.status === "CANCELLED") {
      this.dispatch({ type: "UPLOAD_FAILED", error: { code: "CANCELLED_BY_USER", retryable: true, messageKey: "documentCapture.error.CANCELLED_BY_USER" } });
    } else {
      m?.emit("upload_failed", { mode: this.state.mode, errorCode: res.error.code });
      this.dispatch({ type: "UPLOAD_FAILED", error: res.error });
    }
    await this.effects;
    return res;
  }

  /** Person cancelled: stop the adapter, delete every temp file, release the adapter. */
  async cancel(): Promise<void> {
    this.abort?.abort();
    this.dispatch({ type: "CANCEL" });
    await this.effects;
  }

  /** Screen close or unmount. Safe to call more than once. */
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.cancel();
    this.listeners.clear();
  }

  /* ------------------------------------------------------------ internals */

  private dispatch(action: SessionAction): void {
    const r = reduceSession(this.state, action);
    const changed = r.state !== this.state;
    this.state = r.state;
    for (const e of r.effects) this.effects = this.effects.then(() => this.runEffect(e));
    if (changed) for (const l of [...this.listeners]) l(this.state);
  }

  private async runEffect(e: SessionEffect): Promise<void> {
    if (e.type === "DELETE_FILE") await this.deleteFile(e.file);
    else await this.deleteAll();
  }

  private track(ref: TempFileRef): void { this.files.set(ref.handle, ref); }
  private mark(handle: string, to: TempFileRef["state"]): void { const cur = this.files.get(handle); if (cur && canMoveTemp(cur.state, to)) this.files.set(handle, { ...cur, state: to }); }

  private async deleteFile(ref: TempFileRef): Promise<void> {
    try { await this.cfg.store.delete(ref); } catch { /* left for the next sweep */ }
    this.files.delete(ref.handle);
  }

  private async deleteAll(): Promise<void> {
    const refs = [...this.files.values()];
    for (const r of refs) await this.deleteFile(r);
    for (const id of this.captureIds) { try { await this.cfg.selection.adapter.release(id); } catch { /* idempotent; swept later */ } }
    const sid = this.state.requestId;
    let leftovers: readonly TempFileRef[] = [];
    try { leftovers = (await this.cfg.store.list()).filter((r) => (r.requestId === sid || r.requestId.startsWith(`${sid}.`)) && r.state !== "DELETED"); } catch { /* ignore */ }
    for (const r of leftovers) await this.deleteFile(r);
    this.cfg.metrics?.emit("temp_cleanup", { mode: this.state.mode, pageCount: refs.length + leftovers.length });
  }
}

function anySignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  const c = new AbortController();
  const fire = () => c.abort();
  if (a.aborted || b.aborted) c.abort(); else { a.addEventListener("abort", fire, { once: true }); b.addEventListener("abort", fire, { once: true }); }
  return c.signal;
}
