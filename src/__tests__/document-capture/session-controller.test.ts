import { CaptureError, TEMP_FILE_MAX_AGE_MS, type CaptureMode } from "../../../packages/document-capture/src";
import { planEntries } from "../../../packages/document-capture/src/runtime/capability";
import { CaptureMetrics, METRIC_EVENTS } from "../../../packages/document-capture/src/runtime/metrics";
import { sweepTempFiles, planStartupSweep } from "../../../packages/document-capture/src/session/cleanup";
import { CaptureSessionController, type ControllerConfig } from "../../../packages/document-capture/src/session/controller";
import type { UploadTarget } from "../../../packages/document-capture/src/upload/runner";
import { FakeClock, MemoryStore, caps, failWith, fakeAdapter, okPages, request, syntheticJpeg } from "./runtime-fixtures";

const SQUARE = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }] as const;

function setup(mode: CaptureMode = "DOCUMENT_SCAN", over: Partial<ControllerConfig> = {}, capOver = {}) {
  const clock = new FakeClock(); const store = new MemoryStore(clock); const fa = fakeAdapter(store);
  const c = caps(capOver); const events: Record<string, unknown>[] = [];
  const metrics = new CaptureMetrics({ emit: (e) => events.push(e as Record<string, unknown>) });
  const ctl = new CaptureSessionController({ request: request({ mode }), selection: { adapter: fa.adapter, capabilities: c, plan: planEntries(mode, c) }, store, clock, metrics, ...over });
  return { clock, store, fa, ctl, events, c };
}
const okTarget = (): UploadTarget & { calls: string[] } => { const calls: string[] = []; return { calls, status: async () => [], putChunk: async () => { calls.push("put"); }, complete: async () => { calls.push("complete"); } }; };
const jpeg = () => syntheticJpeg();

describe("controller: capture, review, upload, cleanup", () => {
  it("captures with the scanner, reviews, prepares a stripped copy, uploads, and leaves no temp file", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg(), jpeg()]));
    await ctl.capture();
    expect(ctl.getState().phase).toBe("REVIEW"); expect(ctl.getState().pages).toHaveLength(2); expect(store.count).toBe(2);
    expect(fa.calls[0]).toMatchObject({ method: "scan", maxPages: 5 });
    const prep = await ctl.confirm();
    expect(prep?.parts).toHaveLength(2); expect(ctl.getState().phase).toBe("READY");
    expect(store.count).toBe(2); // two delivery copies; the two originals were deleted right after preparation
    const t = okTarget();
    expect(await ctl.upload(t)).toEqual({ status: "DONE" });
    expect(ctl.getState().phase).toBe("COMPLETED"); expect(store.count).toBe(0); expect(fa.released).toContain("req-0001-synthetic.1"); expect(t.calls.at(-1)).toBe("complete");
  });
  it("asks the adapter only for the pages that are still free, and the effective limit is min(request, adapter)", async () => {
    const { ctl, store, fa } = setup("DOCUMENT_SCAN", {}, { maxPages: 3 });
    expect(ctl.getState().maxPages).toBe(3);
    fa.queue.scan.push(okPages(store, [jpeg()]), okPages(store, [jpeg()]));
    await ctl.capture(); await ctl.capture();
    expect(fa.calls.map((c) => c.maxPages)).toEqual([3, 2]);
  });
  it("a scanner that cannot run falls back to the camera inside one capture call", async () => {
    const { ctl, store, fa, events } = setup(); fa.queue.scan.push(failWith("SCANNER_COMPONENT_DOWNLOAD_REQUIRED")); fa.queue.captureRaw.push(okPages(store, [jpeg()], { origin: "RAW_CAMERA" }));
    await ctl.capture();
    expect(ctl.getState().phase).toBe("REVIEW"); expect(ctl.getState().pages[0].origin).toBe("RAW_CAMERA");
    expect(events.map((e) => e.event)).toEqual(expect.arrayContaining(["fallback_used", "capture_completed"]));
  });
  it("a permission refusal shows a structured error and offers the import path, not a silent switch", async () => {
    const { ctl, fa } = setup("DOCUMENT_SCAN", {}, { nativeScanner: "UNAVAILABLE" }); fa.queue.captureRaw.push(failWith("PERMISSION_BLOCKED"));
    await ctl.capture();
    expect(ctl.getState()).toMatchObject({ phase: "IDLE", error: { code: "PERMISSION_BLOCKED", messageKey: "documentCapture.error.PERMISSION_BLOCKED" } });
    expect(ctl.getRemainingSteps().map((s) => s.path)).toEqual(["IMPORT"]);
    fa.queue.importFiles.push(() => ({ status: "CANCELLED" }));
    await ctl.capture({ path: "IMPORT" });
    expect(fa.calls.map((c) => c.method)).toEqual(["captureRaw", "importFiles"]);
  });
  it("forcing a path the plan does not contain is a structured failure, not a call", async () => {
    const { ctl, fa } = setup("CLINICAL_ORIGINAL");
    await ctl.capture({ path: "NATIVE_SCANNER" });
    expect(ctl.getState().error?.code).toBe("SCANNER_UNAVAILABLE"); expect(fa.calls).toEqual([]);
  });
  it("retake deletes the replaced page's file immediately and keeps order", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg(), jpeg(), jpeg()]));
    await ctl.capture(); const [a, b, c] = ctl.getState().pages; const bHandle = b.file.handle;
    fa.queue.scan.push(okPages(store, [jpeg()]));
    await ctl.retake(b.pageId);
    expect(ctl.getState().pages.map((p) => p.pageId).filter((id) => id === a.pageId || id === c.pageId)).toEqual([a.pageId, c.pageId]);
    expect(ctl.getState().pages[1].pageId).not.toBe(b.pageId);
    expect([...store.files.keys()]).not.toContain(bHandle); expect(store.count).toBe(3);
    expect(fa.calls.at(-1)?.maxPages).toBe(1);
  });
  it("delete, reorder, rotate and crop go through the machine; rotate without an applier is DEVICE_UNSUPPORTED", async () => {
    const applier = { apply: jest.fn() };
    const withApplier = setup("DOCUMENT_SCAN", { editApplier: applier });
    withApplier.fa.queue.scan.push(okPages(withApplier.store, [jpeg(), jpeg()])); await withApplier.ctl.capture();
    const [a, b] = withApplier.ctl.getState().pages;
    withApplier.ctl.rotate(a.pageId, 1); withApplier.ctl.setCrop(a.pageId, SQUARE); withApplier.ctl.reorder(a.pageId, 1);
    expect(withApplier.ctl.getState().pages.map((p) => p.pageId)).toEqual([b.pageId, a.pageId]);
    expect(withApplier.ctl.getState().pages[1].edits).toEqual({ rotation: 1, crop: SQUARE });
    withApplier.ctl.deletePage(b.pageId); await Promise.resolve(); await Promise.resolve();
    expect(withApplier.store.count).toBe(1);
    const noApplier = setup(); noApplier.fa.queue.scan.push(okPages(noApplier.store, [jpeg()])); await noApplier.ctl.capture();
    expect(() => noApplier.ctl.rotate(noApplier.ctl.getState().pages[0].pageId, 1)).toThrow(CaptureError);
  });
  it("clinical original: no scanner, no edits, upload is the untouched file", async () => {
    const { ctl, store, fa } = setup("CLINICAL_ORIGINAL"); const src = jpeg();
    fa.queue.captureRaw.push(okPages(store, [src], { origin: "RAW_CAMERA" }));
    await ctl.capture();
    expect(fa.calls.map((c) => c.method)).toEqual(["captureRaw"]);
    expect(() => ctl.rotate(ctl.getState().pages[0].pageId, 1)).toThrow(); expect(() => ctl.setCrop(ctl.getState().pages[0].pageId, SQUARE)).toThrow();
    const prep = await ctl.confirm();
    expect(prep?.parts[0].file.handle).toBe(ctl.getState().pages[0].file.handle); expect(prep?.metadata.transforms).toEqual([]);
  });
  it("an adapter that reports a transformation for a clinical original is refused and its files are deleted", async () => {
    const { ctl, store, fa } = setup("CLINICAL_ORIGINAL");
    fa.queue.captureRaw.push(okPages(store, [jpeg()], { origin: "RAW_CAMERA", transforms: [{ op: "ENHANCE_CONTRAST", by: "NATIVE_SCANNER" }] }));
    await ctl.capture();
    expect(ctl.getState().error?.code).toBe("TRANSFORMATION_FORBIDDEN"); expect(ctl.getState().pages).toHaveLength(0);
  });
  it("too many pages from an adapter: refused and the new files are not left behind", async () => {
    const { ctl, store, fa } = setup("DOCUMENT_SCAN", {}, { maxPages: 2, multiPage: true });
    fa.queue.scan.push(okPages(store, [jpeg(), jpeg(), jpeg()]));
    await ctl.capture(); expect(ctl.getState().error?.code).toBe("PAGE_LIMIT_EXCEEDED"); expect(store.count).toBe(0);
  });
  it("an UNACCEPTABLE page blocks confirm; the measuring module and thresholds come from the app", async () => {
    const { ctl, store, fa } = setup("DOCUMENT_SCAN", { quality: { thresholds: { BLUR: { warn: 0.5, fail: 0.3, direction: "LOWER_IS_WORSE" } }, measure: async () => ({ blurScore: 0.1 }) } });
    fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture();
    expect(ctl.getState().pages[0].quality).toMatchObject({ state: "UNACCEPTABLE", scope: "LOCAL_HINT_ONLY", hints: ["STEADY_CAMERA"] });
    await expect(ctl.confirm()).rejects.toMatchObject({ code: "QUALITY_UNACCEPTABLE" });
    expect(ctl.getState().phase).toBe("REVIEW");
  });
  it("a measuring module that throws leaves the page unmeasured instead of failing the capture", async () => {
    const { ctl, store, fa } = setup("DOCUMENT_SCAN", { quality: { measure: async () => { throw new Error("native"); } } });
    fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture();
    expect(ctl.getState().phase).toBe("REVIEW");
  });
});

describe("controller: temp-file cleanup on cancel, failure, completion, restart, screen close", () => {
  it("cancel during review deletes every file and releases the adapter", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg(), jpeg()])); await ctl.capture();
    await ctl.cancel();
    expect(ctl.getState().phase).toBe("CANCELLED"); expect(store.count).toBe(0); expect(fa.released.length).toBeGreaterThan(0);
    await ctl.cancel(); // idempotent
    expect(ctl.getState().phase).toBe("CANCELLED");
  });
  it("cancel while the adapter is still capturing: late pages are deleted, not added", async () => {
    const { ctl, store, fa } = setup(); let release!: () => void;
    fa.queue.scan.push(async (req) => { await new Promise<void>((r) => { release = r; }); return okPages(store, [jpeg()])(req) as never; });
    const running = ctl.capture();
    await Promise.resolve(); await Promise.resolve();
    await ctl.cancel(); release(); await running;
    expect(ctl.getState().phase).toBe("CANCELLED"); expect(ctl.getState().pages).toHaveLength(0); expect(store.count).toBe(0);
  });
  it("a prepare failure returns to review with an error and leaves no half-built copy", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [Uint8Array.of(1, 2, 3, 4, 5)])); await ctl.capture(); // not a valid JPEG
    expect(await ctl.confirm()).toBeUndefined();
    expect(ctl.getState()).toMatchObject({ phase: "REVIEW", error: { code: "MIME_NOT_ALLOWED" } }); expect(store.count).toBe(1);
  });
  it("a retryable upload failure keeps the files for a resumed retry; the retry completes and cleans up", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture(); await ctl.confirm();
    let fails = 1; const t = { ...okTarget(), putChunk: async () => { if (fails-- > 0) throw new Error("net"); } };
    const r1 = await ctl.upload(t, { maxAttempts: 1, sleep: async () => undefined });
    expect(r1.status).toBe("FAILED"); expect(ctl.getState()).toMatchObject({ phase: "READY", error: { retryable: true } }); expect(store.count).toBe(1);
    expect((await ctl.upload(t, { maxAttempts: 1 })).status).toBe("DONE"); expect(store.count).toBe(0);
  });
  it("a permanent upload failure cleans up and ends in FAILED", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture(); await ctl.confirm();
    const t = { ...okTarget(), putChunk: async () => { throw Object.assign(new Error("403"), { retryable: false }); } };
    await ctl.upload(t);
    expect(ctl.getState().phase).toBe("FAILED"); expect(store.count).toBe(0);
  });
  it("cancelling an upload in flight cleans up", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture(); await ctl.confirm();
    let hold!: () => void;
    const t = { ...okTarget(), putChunk: () => new Promise<void>((r) => { hold = r; }) };
    const up = ctl.upload(t); await new Promise((r) => setTimeout(r, 0));
    await ctl.cancel(); hold(); await up;
    expect(ctl.getState().phase).toBe("CANCELLED"); expect(store.count).toBe(0);
  });
  it("screen close (dispose) is a cancel and stops notifications", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture();
    const seen = jest.fn(); ctl.subscribe(seen);
    await ctl.dispose(); expect(store.count).toBe(0); const n = seen.mock.calls.length;
    await ctl.dispose(); expect(seen.mock.calls.length).toBe(n);
  });
  it("files an adapter created but never reported are removed by the final sweep of the request", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture();
    store.add("req-0001-synthetic.1", Uint8Array.of(9)); // orphan from the adapter
    await ctl.cancel(); expect(store.count).toBe(0);
  });
  it("a failing delete does not break the flow; the file is left for the next sweep", async () => {
    const { ctl, store, fa } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture();
    store.failDelete = true; await expect(ctl.cancel()).resolves.toBeUndefined(); expect(store.count).toBe(1);
    store.failDelete = false; expect(await sweepTempFiles(store, { nowMs: 0, startup: true })).toBe(1); expect(store.count).toBe(0);
  });
});

describe("restart and age sweeps", () => {
  it("on start every file of a previous process goes, files of active requests stay", async () => {
    const clock = new FakeClock(); const store = new MemoryStore(clock);
    store.add("old-1", Uint8Array.of(1)); store.add("old-2", Uint8Array.of(2), "IN_USE"); store.add("live", Uint8Array.of(3));
    expect(planStartupSweep(await store.list(), new Set(["live"])).map((r) => r.requestId).sort()).toEqual(["old-1", "old-2"]);
    expect(await sweepTempFiles(store, { nowMs: clock.now(), startup: true, activeRequestIds: new Set(["live"]) })).toBe(2);
    expect((await store.list()).map((r) => r.requestId)).toEqual(["live"]);
  });
  it("outside startup only old files and finished states are removed (15 minute rule)", async () => {
    const clock = new FakeClock(); const store = new MemoryStore(clock);
    store.add("a", Uint8Array.of(1)); store.add("b", Uint8Array.of(2), "DISCARDED"); clock.advance(TEMP_FILE_MAX_AGE_MS - 1);
    expect(await sweepTempFiles(store, { nowMs: clock.now() })).toBe(1); // the discarded one only
    clock.advance(1); expect(await sweepTempFiles(store, { nowMs: clock.now() })).toBe(1); expect(store.count).toBe(0);
  });
  it("a delete that fails is not counted and is retried next time", async () => {
    const store = new MemoryStore(); store.add("a", Uint8Array.of(1)); store.failDelete = true;
    expect(await sweepTempFiles(store, { nowMs: 0, startup: true })).toBe(0); store.failDelete = false;
    expect(await sweepTempFiles(store, { nowMs: 0, startup: true })).toBe(1);
  });
});

describe("privacy-safe metrics", () => {
  it("emits only allowlisted tokens and numbers for the whole flow: no request id, page id, file name, handle, uri or content", async () => {
    const { ctl, store, fa, events } = setup(); fa.queue.scan.push(okPages(store, [jpeg()])); await ctl.capture(); await ctl.confirm(); await ctl.upload(okTarget());
    expect(events.length).toBeGreaterThan(4);
    const allowed = new Set(["event", "mode", "adapterId", "pageCount", "qualityState", "errorCode", "durationMs", "byteSizeBucket", "compressionProfile"]);
    const flat = JSON.stringify(events);
    for (const e of events) { for (const k of Object.keys(e)) expect(allowed.has(k)).toBe(true); expect(METRIC_EVENTS).toContain(e.event); }
    for (const secret of ["req-0001", "pg-", "mem://", "page-001", ".jpg", "kdc1-", "SYNTHETIC"]) expect(flat).not.toContain(secret);
    expect(events.map((e) => e.event)).toEqual(expect.arrayContaining(["capture_started", "capture_completed", "quality_shown", "upload_prepared", "upload_completed", "temp_cleanup"]));
  });
  it("drops forbidden fields even when a caller passes them, and ignores an unknown event name", () => {
    const sink = { emit: jest.fn() }; const m = new CaptureMetrics(sink);
    m.emit("capture_failed", { errorCode: "INTERNAL", filename: "id-card.jpg", requestId: "r", text: "Ahmed", gps: "1,2", durationMs: 5 });
    m.emit("not_an_event" as never, { mode: "ID_DOCUMENT" });
    expect(sink.emit.mock.calls).toEqual([[{ event: "capture_failed", errorCode: "INTERNAL", durationMs: 5 }]]);
  });
  it("a throwing sink never breaks capture", () => { expect(() => new CaptureMetrics({ emit: () => { throw new Error("x"); } }).emit("capture_started")).not.toThrow(); });
});
