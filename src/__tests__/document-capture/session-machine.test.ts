import { CAPTURE_MODES, CaptureError, TRANSFORM_OPERATIONS, type CapturedPage, type CaptureMode, type TempFileRef } from "../../../packages/document-capture/src";
import { NO_EDITS, cropEdits, hasEdits, isValidCrop, rotateEdits, type CropQuad } from "../../../packages/document-capture/src/session/edits";
import { allowedActions, canAddPage, canConfirm, initialSession, isTerminal, reduceSession, type SessionAction, type SessionPhase, type SessionState } from "../../../packages/document-capture/src/session/session";
import { assessPageQuality } from "../../../packages/document-capture/src/session/quality-model";

const DOC_MODES: CaptureMode[] = ["DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD"];
const ref = (h: string): TempFileRef => ({ handle: h, uri: `mem://${h}`, createdAtMs: 0, requestId: "r", state: "CREATED" });
const page = (id: string): CapturedPage => ({ pageId: id, file: ref(`f-${id}`), mime: "image/jpeg", byteSize: 10, origin: "NATIVE_SCANNER" });
const SQUARE: CropQuad = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];

const run = (s: SessionState, ...actions: SessionAction[]) => { let st = s; const effects: unknown[] = []; for (const a of actions) { const r = reduceSession(st, a); st = r.state; effects.push(...r.effects); } return { st, effects }; };
const start = (mode: CaptureMode = "DOCUMENT_SCAN", maxPages = 3, options = {}) => initialSession({ requestId: "r", mode, maxPages, options });
const withPages = (ids: string[], mode: CaptureMode = "DOCUMENT_SCAN", maxPages = 5) => run(start(mode, maxPages), { type: "BEGIN_CAPTURE" }, { type: "PAGES_CAPTURED", pages: ids.map(page) }).st;
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as CaptureError).code; } return "NO_THROW"; };

describe("session state machine: phases", () => {
  it("walks the happy path IDLE to COMPLETED and deletes everything at the end", () => {
    const { st, effects } = run(start(), { type: "BEGIN_CAPTURE" }, { type: "PAGES_CAPTURED", pages: [page("a")] }, { type: "CONFIRM" }, { type: "PREPARED", supersededFiles: [] }, { type: "UPLOAD_STARTED" }, { type: "UPLOAD_DONE" });
    expect(st.phase).toBe("COMPLETED");
    expect(effects).toEqual([{ type: "DELETE_ALL" }]);
  });
  it("rejects every action that the phase does not allow, leaving the state untouched", () => {
    const phases: SessionPhase[] = ["IDLE", "CAPTURING", "REVIEW", "PREPARING", "READY", "UPLOADING", "COMPLETED", "CANCELLED", "FAILED"];
    const all: SessionAction[] = [{ type: "BEGIN_CAPTURE" }, { type: "BEGIN_RETAKE", pageId: "a" }, { type: "PAGES_CAPTURED", pages: [page("z")] }, { type: "CAPTURE_CANCELLED" }, { type: "DELETE_PAGE", pageId: "a" }, { type: "REORDER", pageId: "a", toIndex: 0 }, { type: "CONFIRM" }, { type: "PREPARED", supersededFiles: [] }, { type: "UPLOAD_STARTED" }, { type: "UPLOAD_DONE" }];
    for (const phase of phases) for (const a of all) {
      if (allowedActions(phase).includes(a.type)) continue;
      const s = { ...withPages(["a"]), phase };
      expect(code(() => reduceSession(s, a))).toBe("INTERNAL");
    }
  });
  it("terminal phases accept nothing but a harmless repeated cancel", () => {
    for (const p of ["COMPLETED", "CANCELLED", "FAILED"] as const) {
      const s = { ...start(), phase: p };
      expect(isTerminal(p)).toBe(true);
      expect(reduceSession(s, { type: "CANCEL" })).toEqual({ state: s, effects: [] });
      expect(code(() => reduceSession(s, { type: "BEGIN_CAPTURE" }))).toBe("INTERNAL");
    }
  });
  it("cancel from any live phase deletes everything", () => {
    for (const phase of ["IDLE", "CAPTURING", "REVIEW", "PREPARING", "READY", "UPLOADING"] as const) {
      const r = reduceSession({ ...withPages(["a"]), phase }, { type: "CANCEL" });
      expect(r.state.phase).toBe("CANCELLED"); expect(r.effects).toEqual([{ type: "DELETE_ALL" }]);
    }
  });
  it("a cancelled first capture returns to IDLE so the person can try again; a failed capture keeps the pages", () => {
    expect(run(start(), { type: "BEGIN_CAPTURE" }, { type: "CAPTURE_CANCELLED" }).st.phase).toBe("IDLE");
    const failed = run(withPages(["a"]), { type: "BEGIN_CAPTURE" }, { type: "CAPTURE_FAILED", error: { code: "PERMISSION_DENIED", retryable: true, messageKey: "k" } }).st;
    expect(failed.phase).toBe("REVIEW"); expect(failed.pages).toHaveLength(1); expect(failed.error?.code).toBe("PERMISSION_DENIED");
    expect(run(failed, { type: "BEGIN_CAPTURE" }).st.error).toBeUndefined();
  });
});

describe("pages: add, limit, retake, delete, reorder", () => {
  it("adds pages up to the limit and refuses more with PAGE_LIMIT_EXCEEDED", () => {
    const s = withPages(["a", "b", "c"], "DOCUMENT_SCAN", 3);
    expect(canAddPage(s)).toBe(false);
    expect(code(() => reduceSession(s, { type: "BEGIN_CAPTURE" }))).toBe("PAGE_LIMIT_EXCEEDED");
    const two = withPages(["a", "b"], "DOCUMENT_SCAN", 3);
    expect(code(() => run(two, { type: "BEGIN_CAPTURE" }, { type: "PAGES_CAPTURED", pages: [page("c"), page("d")] }))).toBe("PAGE_LIMIT_EXCEEDED");
  });
  it("retake replaces in place and discards the old file as soon as the replacement is accepted", () => {
    const s = withPages(["a", "b", "c"]);
    const r = run(s, { type: "BEGIN_RETAKE", pageId: "b" }, { type: "PAGES_CAPTURED", pages: [page("b2")] });
    expect(r.st.pages.map((p) => p.pageId)).toEqual(["a", "b2", "c"]);
    expect(r.effects).toEqual([{ type: "DELETE_FILE", file: s.pages[1].file }]);
    expect(r.st.retakePageId).toBeUndefined();
  });
  it("a cancelled retake keeps the original page and deletes nothing", () => {
    const r = run(withPages(["a"]), { type: "BEGIN_RETAKE", pageId: "a" }, { type: "CAPTURE_CANCELLED" });
    expect(r.st.pages.map((p) => p.pageId)).toEqual(["a"]); expect(r.effects).toEqual([]); expect(r.st.phase).toBe("REVIEW");
  });
  it("a retake must return exactly one page", () => {
    expect(code(() => run(withPages(["a"]), { type: "BEGIN_RETAKE", pageId: "a" }, { type: "PAGES_CAPTURED", pages: [page("x"), page("y")] }))).toBe("PAGE_LIMIT_EXCEEDED");
  });
  it("delete removes the page and its file; deleting the last page returns to IDLE", () => {
    const s = withPages(["a", "b"]);
    const r = run(s, { type: "DELETE_PAGE", pageId: "a" });
    expect(r.st.pages.map((p) => p.pageId)).toEqual(["b"]); expect(r.effects).toEqual([{ type: "DELETE_FILE", file: s.pages[0].file }]);
    expect(run(r.st, { type: "DELETE_PAGE", pageId: "b" }).st.phase).toBe("IDLE");
    expect(code(() => reduceSession(s, { type: "DELETE_PAGE", pageId: "nope" }))).toBe("INTERNAL");
  });
  it("reorder moves one page and validates the target", () => {
    const s = withPages(["a", "b", "c"]);
    expect(run(s, { type: "REORDER", pageId: "a", toIndex: 2 }).st.pages.map((p) => p.pageId)).toEqual(["b", "c", "a"]);
    expect(run(s, { type: "REORDER", pageId: "c", toIndex: 0 }).st.pages.map((p) => p.pageId)).toEqual(["c", "a", "b"]);
    for (const bad of [-1, 3, 1.5, Number.NaN]) expect(code(() => reduceSession(s, { type: "REORDER", pageId: "a", toIndex: bad }))).toBe("INTERNAL");
  });
  it("does not mutate the previous state", () => {
    const s = withPages(["a", "b"]); const before = JSON.stringify(s);
    run(s, { type: "REORDER", pageId: "a", toIndex: 1 }, { type: "DELETE_PAGE", pageId: "b" });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe("rotate and crop-adjust model", () => {
  it("rotation wraps in quarter turns, both directions", () => {
    let e = NO_EDITS;
    e = rotateEdits("DOCUMENT_SCAN", e, 1); expect(e.rotation).toBe(1);
    e = rotateEdits("DOCUMENT_SCAN", e, 3); expect(e.rotation).toBe(0);
    e = rotateEdits("DOCUMENT_SCAN", e, -1); expect(e.rotation).toBe(3);
    expect(hasEdits(e)).toBe(true); expect(hasEdits(NO_EDITS)).toBe(false);
    expect(code(() => rotateEdits("DOCUMENT_SCAN", NO_EDITS, 0.5))).toBe("INTERNAL");
  });
  it("accepts a sound quad and rejects degenerate, out of range, bow-tie and tiny quads", () => {
    expect(isValidCrop(SQUARE)).toBe(true);
    expect(isValidCrop([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBe(true);
    expect(isValidCrop([{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }])).toBe(false);
    expect(isValidCrop([{ x: -0.1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBe(false);
    expect(isValidCrop([{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.9, y: 0.1 }, { x: 0.1, y: 0.9 }])).toBe(false);
    expect(isValidCrop([{ x: 0.4, y: 0.4 }, { x: 0.5, y: 0.4 }, { x: 0.5, y: 0.5 }, { x: 0.4, y: 0.5 }])).toBe(false);
    expect(isValidCrop([{ x: Number.NaN, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBe(false);
    expect(isValidCrop(SQUARE.slice(0, 3) as unknown as CropQuad)).toBe(false);
  });
  it("sets and clears a crop in the session; invalid crops throw", () => {
    const s = withPages(["a"]);
    const c = run(s, { type: "ROTATE", pageId: "a", turns: 1 }, { type: "SET_CROP", pageId: "a", crop: SQUARE }).st;
    expect(c.pages[0].edits).toEqual({ rotation: 1, crop: SQUARE });
    expect(run(c, { type: "SET_CROP", pageId: "a", crop: null }).st.pages[0].edits).toEqual({ rotation: 1 });
    expect(code(() => reduceSession(s, { type: "SET_CROP", pageId: "a", crop: [SQUARE[0], SQUARE[0], SQUARE[0], SQUARE[0]] }))).toBe("INTERNAL");
  });
  it.each(CAPTURE_MODES.filter((m) => !DOC_MODES.includes(m)))("%s: rotate and crop are hard errors (TRANSFORMATION_FORBIDDEN)", (mode) => {
    const s = withPages(["a"], mode);
    expect(code(() => reduceSession(s, { type: "ROTATE", pageId: "a", turns: 1 }))).toBe("TRANSFORMATION_FORBIDDEN");
    expect(code(() => reduceSession(s, { type: "SET_CROP", pageId: "a", crop: SQUARE }))).toBe("TRANSFORMATION_FORBIDDEN");
    expect(code(() => reduceSession(s, { type: "SET_CROP", pageId: "a", crop: null }))).toBe("TRANSFORMATION_FORBIDDEN");
  });
  it("covers every transformation operation the model can queue", () => {
    for (const op of ["ROTATE", "CROP", "PERSPECTIVE_CORRECT"] as const) expect(TRANSFORM_OPERATIONS).toContain(op);
  });
});

describe("quality gate in the session", () => {
  const bad = (id: string) => assessPageQuality({ pageId: id, mode: "DOCUMENT_SCAN", mime: "image/jpeg", byteSize: 10, measurements: { blurScore: 0.1 }, thresholds: { BLUR: { warn: 0.5, fail: 0.3, direction: "LOWER_IS_WORSE" } } });
  it("an UNACCEPTABLE page blocks CONFIRM until it is retaken", () => {
    const s = run(withPages(["a"]), { type: "SET_QUALITY", assessment: bad("a") }).st;
    expect(canConfirm(s)).toBe(false);
    expect(code(() => reduceSession(s, { type: "CONFIRM" }))).toBe("QUALITY_UNACCEPTABLE");
    const retaken = run(s, { type: "BEGIN_RETAKE", pageId: "a" }, { type: "PAGES_CAPTURED", pages: [page("a2")] }).st;
    expect(canConfirm(retaken)).toBe(true);
  });
  it("override is refused unless the owner allows it, and only applies to an UNACCEPTABLE page", () => {
    const s = run(withPages(["a"]), { type: "SET_QUALITY", assessment: bad("a") }).st;
    expect(code(() => reduceSession(s, { type: "OVERRIDE_QUALITY", pageId: "a" }))).toBe("QUALITY_UNACCEPTABLE");
    const open = run(start("DOCUMENT_SCAN", 3, { allowQualityOverride: true }), { type: "BEGIN_CAPTURE" }, { type: "PAGES_CAPTURED", pages: [page("a")] }, { type: "SET_QUALITY", assessment: bad("a") }, { type: "OVERRIDE_QUALITY", pageId: "a" }).st;
    expect(canConfirm(open)).toBe(true);
    expect(run(open, { type: "SET_QUALITY", assessment: bad("a") }).st.pages[0].qualityOverridden).toBe(false); // a new measurement resets the override
  });
  it("a WARNING or an unmeasured page never blocks", () => {
    const warn = assessPageQuality({ pageId: "a", mode: "DOCUMENT_SCAN", mime: "image/jpeg", byteSize: 10, measurements: { blurScore: 0.4 }, thresholds: { BLUR: { warn: 0.5, fail: 0.3, direction: "LOWER_IS_WORSE" } } });
    expect(warn.state).toBe("WARNING");
    expect(canConfirm(run(withPages(["a"]), { type: "SET_QUALITY", assessment: warn }).st)).toBe(true);
    expect(canConfirm(withPages(["a"]))).toBe(true);
  });
  it("CONFIRM needs at least one page", () => { expect(code(() => reduceSession({ ...start(), phase: "REVIEW" }, { type: "CONFIRM" }))).toBe("INTERNAL"); });
});

describe("upload phases", () => {
  const ready = () => run(withPages(["a"]), { type: "CONFIRM" }, { type: "PREPARED", supersededFiles: [] }).st;
  it("PREPARED deletes superseded originals; PREPARE_FAILED deletes partial copies and returns to review with the error", () => {
    const f = ref("old");
    expect(run(withPages(["a"]), { type: "CONFIRM" }, { type: "PREPARED", supersededFiles: [f] }).effects).toEqual([{ type: "DELETE_FILE", file: f }]);
    const r = run(withPages(["a"]), { type: "CONFIRM" }, { type: "PREPARE_FAILED", error: { code: "INTERNAL", retryable: false, messageKey: "k" }, createdFiles: [f] });
    expect(r.st.phase).toBe("REVIEW"); expect(r.effects).toEqual([{ type: "DELETE_FILE", file: f }]);
  });
  it("a retryable upload failure keeps files and returns to READY; a permanent one cleans up and fails", () => {
    const up = run(ready(), { type: "UPLOAD_STARTED" }).st;
    const retry = reduceSession(up, { type: "UPLOAD_FAILED", error: { code: "INTERNAL", retryable: true, messageKey: "k" } });
    expect(retry.state.phase).toBe("READY"); expect(retry.effects).toEqual([]);
    const dead = reduceSession(up, { type: "UPLOAD_FAILED", error: { code: "INTERNAL", retryable: false, messageKey: "k" } });
    expect(dead.state.phase).toBe("FAILED"); expect(dead.effects).toEqual([{ type: "DELETE_ALL" }]);
  });
  it("FAIL is fatal and cleans up", () => {
    const r = reduceSession(withPages(["a"]), { type: "FAIL", error: { code: "INTERNAL", retryable: false, messageKey: "k" } });
    expect(r.state.phase).toBe("FAILED"); expect(r.effects).toEqual([{ type: "DELETE_ALL" }]);
  });
});
