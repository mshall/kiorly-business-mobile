import { AdapterRegistry, CaptureError, CAPTURE_MODES, MODE_POLICIES } from "../../../packages/document-capture/src";
import { effectiveMaxPages, planEntries, runEntryPlan, selectAdapter, validateOutcome } from "../../../packages/document-capture/src/runtime/capability";
import { CaptureMetrics } from "../../../packages/document-capture/src/runtime/metrics";
import { caps, failWith, fakeAdapter, MemoryStore, okPages, pagesOutcome, request } from "./runtime-fixtures";
import type { CaptureAdapter } from "../../../packages/document-capture/src/types";

const DOC = ["DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD"] as const;

describe("entry plan from mode policy and capabilities", () => {
  it("document mode: scanner, then camera, then import", () => {
    expect(planEntries("ID_DOCUMENT", caps()).steps.map((s) => s.path)).toEqual(["NATIVE_SCANNER", "RAW_CAMERA", "IMPORT"]);
  });
  it.each(["CLINICAL_ORIGINAL", "GENERIC_FILE_IMPORT"] as const)("%s never gets the native scanner, even when it is available", (m) => {
    const p = planEntries(m, caps());
    expect(p.steps.map((s) => s.path)).not.toContain("NATIVE_SCANNER");
    expect(p.skipped).toContainEqual({ path: "NATIVE_SCANNER", reason: "MODE_POLICY" });
  });
  it("delegated modes only get import", () => {
    expect(planEntries("DICOM_ORIGINAL", caps()).steps.map((s) => s.path)).toEqual(["IMPORT"]);
    expect(planEntries("AESTHETICS_ORIGINAL", caps()).steps.map((s) => s.path)).toEqual(["IMPORT"]);
    expect(planEntries("CALIBRATED_3D_CAPTURE", caps()).steps).toEqual([]);
  });
  it("never lists a path the mode policy refuses (all modes, all capability shapes)", () => {
    for (const mode of CAPTURE_MODES) for (const ns of ["AVAILABLE", "REQUIRES_COMPONENT_DOWNLOAD", "UNAVAILABLE", "UNVERIFIED"] as const) {
      const pol = MODE_POLICIES[mode];
      for (const s of planEntries(mode, caps({ nativeScanner: ns }), { tryUnverifiedNative: true }).steps) {
        if (s.path === "NATIVE_SCANNER") expect(pol.nativeScannerAllowed && !pol.captureDelegatedToOwner).toBe(true);
        if (s.path === "RAW_CAMERA") expect(pol.rawCameraAllowed && !pol.captureDelegatedToOwner).toBe(true);
        if (s.path === "IMPORT") expect(pol.importFileAllowed).toBe(true);
      }
    }
  });
  it("an UNVERIFIED scanner is not assumed to work unless the caller opts in", () => {
    const c = caps({ nativeScanner: "UNVERIFIED" });
    expect(planEntries("DOCUMENT_SCAN", c).steps.map((s) => s.path)).toEqual(["RAW_CAMERA", "IMPORT"]);
    expect(planEntries("DOCUMENT_SCAN", c).skipped).toContainEqual({ path: "NATIVE_SCANNER", reason: "UNVERIFIED" });
    expect(planEntries("DOCUMENT_SCAN", c, { tryUnverifiedNative: true }).steps[0].path).toBe("NATIVE_SCANNER");
  });
  it("a scanner that needs a first-use download is flagged online and skipped offline", () => {
    const c = caps({ nativeScanner: "REQUIRES_COMPONENT_DOWNLOAD", needsNetworkForFirstUse: true });
    expect(planEntries("DOCUMENT_SCAN", c).steps[0]).toEqual({ path: "NATIVE_SCANNER", requiresComponentDownload: true });
    const off = planEntries("DOCUMENT_SCAN", c, { online: false });
    expect(off.steps.map((s) => s.path)).toEqual(["RAW_CAMERA", "IMPORT"]);
    expect(off.skipped).toContainEqual({ path: "NATIVE_SCANNER", reason: "OFFLINE_DOWNLOAD_REQUIRED" });
  });
  it("capability gaps shrink the plan", () => {
    expect(planEntries("DOCUMENT_SCAN", caps({ nativeScanner: "UNAVAILABLE", rawCamera: false })).steps.map((s) => s.path)).toEqual(["IMPORT"]);
  });
  it("page limit is the smaller of the request and the adapter, and 1 for a single-page adapter", () => {
    expect(effectiveMaxPages(20, caps({ maxPages: 10 }))).toBe(10);
    expect(effectiveMaxPages(3, caps({ maxPages: 10 }))).toBe(3);
    expect(effectiveMaxPages(8, caps({ multiPage: false }))).toBe(1);
    expect(effectiveMaxPages(8, caps({ maxPages: undefined }))).toBe(8);
    expect(effectiveMaxPages(0, caps())).toBe(1);
  });
});

describe("adapter selection with fallbacks", () => {
  const build = (flavor: ConstructorParameters<typeof AdapterRegistry>[0]) => new AdapterRegistry(flavor);
  const entry = (a: CaptureAdapter, load = jest.fn(async () => a)) => ({ manifest: a.manifest, load });

  it("picks the first platform whose adapter detects a usable path; loads lazily, once", async () => {
    const store = new MemoryStore();
    const web = fakeAdapter(store, { id: "web", platform: "web", vendor: "none", capabilities: caps({ nativeScanner: "UNAVAILABLE" }, "web") });
    const load = jest.fn(async () => web.adapter);
    const r = build("web"); r.register({ manifest: web.adapter.manifest, load });
    expect(load).not.toHaveBeenCalled();
    const sel = await selectAdapter(r, ["ios", "web"], { mode: "DOCUMENT_SCAN" });
    expect(load).toHaveBeenCalledTimes(1);
    expect(sel.adapter.manifest.id).toBe("web");
    expect(sel.attempts.map((a) => a.result)).toEqual(["NO_ADAPTER", "SELECTED"]);
  });
  it("skips an adapter whose detect() throws or times out and records why", async () => {
    const store = new MemoryStore();
    const bad = fakeAdapter(store, { id: "android-mlkit", platform: "android", detect: async () => { throw new Error("C:\\secret\\path"); } });
    const slow = fakeAdapter(store, { id: "web", platform: "web", vendor: "none", detect: () => new Promise(() => undefined) });
    const r = build("web"); r.register(entry(slow.adapter));
    jest.useFakeTimers();
    const p = selectAdapter(r, ["web"], { mode: "DOCUMENT_SCAN", detectTimeoutMs: 50 });
    const assertion = expect(p).rejects.toMatchObject({ code: "SCANNER_UNAVAILABLE" });
    await jest.advanceTimersByTimeAsync(60);
    await assertion;
    jest.useRealTimers();
    const r2 = new AdapterRegistry("play-gms"); r2.register(entry(bad.adapter));
    await expect(selectAdapter(r2, ["android"], { mode: "DOCUMENT_SCAN" })).rejects.toMatchObject({ code: "SCANNER_UNAVAILABLE" });
  });
  it("reports ADAPTER_NOT_FOUND when nothing is registered for any platform", async () => {
    await expect(selectAdapter(build("web"), ["ios", "android"], { mode: "DOCUMENT_SCAN" })).rejects.toMatchObject({ code: "ADAPTER_NOT_FOUND" });
  });
  it("an adapter with no usable path for the mode is skipped (calibrated 3D has no import)", async () => {
    const store = new MemoryStore();
    const a = fakeAdapter(store, { id: "web", platform: "web", vendor: "none" });
    const r = build("web"); r.register(entry(a.adapter));
    await expect(selectAdapter(r, ["web"], { mode: "CALIBRATED_3D_CAPTURE" })).rejects.toMatchObject({ code: "SCANNER_UNAVAILABLE" });
  });
  it("a Huawei build can never select the Google adapter (registry refuses it before selection)", () => {
    const store = new MemoryStore();
    const g = fakeAdapter(store, { id: "android-mlkit", platform: "android", vendor: "google" });
    expect(() => build("huawei-appgallery").register(entry(g.adapter))).toThrow(CaptureError);
  });
});

describe("running a plan", () => {
  const setup = (mode = "DOCUMENT_SCAN" as const, over = {}) => {
    const store = new MemoryStore(); const fa = fakeAdapter(store);
    const c = caps(over); const plan = planEntries(mode, c);
    return { store, fa, c, plan, req: request({ mode }) };
  };
  it("falls back from a scanner that is unavailable to the camera and reports it", async () => {
    const { store, fa, c, plan, req } = setup();
    fa.queue.scan.push(failWith("SCANNER_UNAVAILABLE"));
    fa.queue.captureRaw.push(okPages(store, [new Uint8Array([1, 2, 3])], { origin: "RAW_CAMERA" }));
    const sink = { emit: jest.fn() };
    const res = await runEntryPlan(fa.adapter, c, plan, req, { metrics: new CaptureMetrics(sink) });
    expect(res.outcome.status).toBe("COMPLETED");
    expect(res.usedPath).toBe("RAW_CAMERA");
    expect(res.fellBackFrom).toEqual(["NATIVE_SCANNER"]);
    expect(sink.emit).toHaveBeenCalledWith({ event: "fallback_used", mode: "DOCUMENT_SCAN", adapterId: "android-mlkit", errorCode: "SCANNER_UNAVAILABLE" });
    expect(fa.released).toEqual([req.requestId]); // the failed attempt's files are released
  });
  it("the whole chain unavailable ends in a structured error", async () => {
    const { fa, c, plan, req } = setup();
    for (const q of [fa.queue.scan, fa.queue.captureRaw, fa.queue.importFiles]) q.push(failWith("DEVICE_UNSUPPORTED"));
    const res = await runEntryPlan(fa.adapter, c, plan, req);
    expect(res.outcome).toMatchObject({ status: "FAILED", error: { code: "DEVICE_UNSUPPORTED" } });
    expect(res.fellBackFrom).toEqual(["NATIVE_SCANNER", "RAW_CAMERA"]);
  });
  it("a camera permission refusal stops and offers the remaining import path instead of switching silently", async () => {
    const { fa, c, req } = setup("DOCUMENT_SCAN", { nativeScanner: "UNAVAILABLE" });
    fa.queue.captureRaw.push(failWith("PERMISSION_DENIED"));
    const res = await runEntryPlan(fa.adapter, c, planEntries("DOCUMENT_SCAN", c), req);
    expect(res.outcome).toMatchObject({ status: "FAILED", error: { code: "PERMISSION_DENIED", retryable: true } });
    expect(res.remaining.map((s) => s.path)).toEqual(["IMPORT"]);
    expect(fa.calls.map((x) => x.method)).toEqual(["captureRaw"]);
  });
  it("cancellation is returned as is and is not a failure", async () => {
    const { fa, c, plan, req } = setup();
    expect((await runEntryPlan(fa.adapter, c, plan, req)).outcome.status).toBe("CANCELLED");
  });
  it("an adapter that throws is turned into INTERNAL without its message", async () => {
    const { fa, c, req } = setup("DOCUMENT_SCAN", { nativeScanner: "AVAILABLE" });
    fa.queue.scan.push(() => { throw new Error("/Users/someone/private.jpg"); });
    const res = await runEntryPlan(fa.adapter, c, { steps: [{ path: "NATIVE_SCANNER" }], skipped: [] }, req);
    expect(res.outcome).toMatchObject({ status: "FAILED", error: { code: "INTERNAL" } });
    expect(JSON.stringify(res)).not.toContain("private.jpg");
  });
  it("a hand-made plan cannot push a clinical original through the scanner", async () => {
    const { fa, c } = setup();
    const res = await runEntryPlan(fa.adapter, c, { steps: [{ path: "NATIVE_SCANNER" }], skipped: [] }, request({ mode: "CLINICAL_ORIGINAL" }));
    expect(res.outcome).toMatchObject({ status: "FAILED", error: { code: "SCANNER_NOT_ALLOWED_FOR_MODE" } });
    expect(fa.calls).toEqual([]);
  });
  it("an already aborted signal cancels before any adapter call", async () => {
    const { fa, c, plan, req } = setup();
    const ac = new AbortController(); ac.abort();
    const res = await runEntryPlan(fa.adapter, c, plan, req, { signal: ac.signal });
    expect(res.outcome.status).toBe("CANCELLED");
    expect(fa.calls).toEqual([]);
  });
});

describe("outcome validation (defence in depth)", () => {
  const store = new MemoryStore();
  const c = caps({ maxPages: 2 });
  it("rejects a clinical original that reports a transformation, with the clinical-integrity error", () => {
    const req = request({ mode: "CLINICAL_ORIGINAL" });
    const o = pagesOutcome(store, req, [new Uint8Array([1])], { transforms: [{ op: "ENHANCE_CONTRAST", by: "NATIVE_SCANNER" }] });
    expect(validateOutcome(req, c, o)).toMatchObject({ status: "FAILED", error: { code: "TRANSFORMATION_FORBIDDEN" } });
  });
  it("accepts the same transformation for a document mode", () => {
    const req = request();
    expect(validateOutcome(req, c, pagesOutcome(store, req, [new Uint8Array([1])], { transforms: [{ op: "CROP", by: "NATIVE_SCANNER" }] })).status).toBe("COMPLETED");
  });
  it("rejects an unknown transformation and too many pages and an empty result", () => {
    const req = request();
    expect(validateOutcome(req, c, pagesOutcome(store, req, [new Uint8Array([1])], { transforms: [{ op: "SHARPEN" as never, by: "NATIVE_SCANNER" }] }))).toMatchObject({ status: "FAILED", error: { code: "INTERNAL" } });
    expect(validateOutcome(req, c, pagesOutcome(store, req, [new Uint8Array([1]), new Uint8Array([1]), new Uint8Array([1])]))).toMatchObject({ status: "FAILED", error: { code: "PAGE_LIMIT_EXCEEDED" } });
    expect(validateOutcome(req, c, pagesOutcome(store, req, []))).toMatchObject({ status: "FAILED", error: { code: "INTERNAL" } });
  });
  it("document modes list: all seven allow a scanner transformation", () => {
    for (const mode of DOC) { const req = request({ mode }); expect(validateOutcome(req, c, pagesOutcome(store, req, [new Uint8Array([1])], { transforms: [{ op: "PERSPECTIVE_CORRECT", by: "NATIVE_SCANNER" }] })).status).toBe("COMPLETED"); }
  });
});
