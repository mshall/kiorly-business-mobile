import { DEFAULT_INK_POLICY, StrokeRecorder, normalizeStrokes, strokeDigest, validateStrokes, SignatureError, type StrokeCapture } from "../../../packages/signature/src";
import { FakeSurface, recorderFor, syntheticSignature } from "../../../packages/signature/src/testing";
import * as util from "util";

const S = { width: 600, height: 200 };
const line = (n: number, x0 = 50, x1 = 550, y = 100, jitter = 0): StrokeCapture => ({ surface: S, strokes: [{ points: Array.from({ length: n }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / Math.max(1, n - 1), y: y + (i % 2) * jitter })) }] });

describe("minimum-ink validation", () => {
  it("accepts a synthetic signature and reports metrics", () => {
    const v = validateStrokes(syntheticSignature(S));
    expect(v.ok).toBe(true);
    expect(v.metrics.strokeCount).toBe(2);
    expect(v.metrics.pointCount).toBe(80);
    expect(v.metrics.bbox!.minX).toBeGreaterThan(0);
  });
  it("rejects empty, a dot, too few points, a tiny scribble and a flat line", () => {
    expect(validateStrokes({ surface: S, strokes: [] }).reasons).toEqual(expect.arrayContaining(["TOO_FEW_STROKES", "TOO_FEW_POINTS", "TOO_SHORT"]));
    const dot = validateStrokes({ surface: S, strokes: [{ points: Array.from({ length: 30 }, () => ({ x: 300, y: 100 })) }] });
    expect(dot.ok).toBe(false); expect(dot.reasons).toEqual(expect.arrayContaining(["TOO_SHORT", "TOO_NARROW", "TOO_FLAT"]));
    expect(validateStrokes(line(5)).reasons).toContain("TOO_FEW_POINTS");
    const tiny = validateStrokes({ surface: S, strokes: [{ points: Array.from({ length: 20 }, (_, i) => ({ x: 300 + (i % 4) * 2, y: 100 + (i % 3) * 2 })) }] });
    expect(tiny.reasons).toEqual(expect.arrayContaining(["TOO_SHORT", "TOO_NARROW"]));
    expect(validateStrokes(line(40)).reasons).toEqual(["TOO_FLAT"]); // a ruler-straight line is not a signature under the default policy
    expect(validateStrokes(line(40, 50, 550, 100, 12)).ok).toBe(true);
  });
  it("rejects malformed input without throwing", () => {
    expect(validateStrokes({ surface: { width: 0, height: 10 }, strokes: [] }).reasons).toEqual(["BAD_SURFACE"]);
    const nan: StrokeCapture = { surface: S, strokes: [{ points: [{ x: NaN, y: 1 }] }] };
    expect(validateStrokes(nan).reasons).toContain("NON_FINITE");
    const out: StrokeCapture = { surface: S, strokes: [{ points: [{ x: 700, y: 1 }] }] };
    expect(validateStrokes(out).reasons).toContain("OUT_OF_BOUNDS");
    expect(validateStrokes({ surface: S, strokes: [{ points: [{ x: -1.5, y: 1 }] }] }).reasons).not.toContain("OUT_OF_BOUNDS"); // inside the touch tolerance
    expect(validateStrokes({ surface: S, strokes: [{ points: [{ x: 1, y: 1, p: 2 }] }] }).reasons).toContain("PRESSURE_RANGE");
    expect(validateStrokes({ surface: S, strokes: [{ points: [{ x: 1, y: 1, p: 0.5 }, { x: 2, y: 2 }] }] }).reasons).toContain("PRESSURE_INCONSISTENT");
    expect(validateStrokes({ surface: S, strokes: [{ points: [{ x: 1, y: 1, t: 5 }, { x: 2, y: 2, t: 4 }] }] }).reasons).toContain("TIME_NOT_MONOTONIC");
    expect(validateStrokes({ surface: S, strokes: [{ points: [{ x: 1, y: 1, t: 5 }, { x: 2, y: 2 }] }] }).reasons).toContain("TIME_INCONSISTENT");
  });
  it("enforces size limits", () => {
    const many = { surface: S, strokes: Array.from({ length: DEFAULT_INK_POLICY.maxStrokes + 1 }, () => ({ points: [{ x: 1, y: 1 }] })) };
    expect(validateStrokes(many).reasons).toContain("TOO_MANY_STROKES");
    const long = { surface: S, strokes: [{ points: Array.from({ length: DEFAULT_INK_POLICY.maxPointsPerStroke + 1 }, (_, i) => ({ x: i % 600, y: 10 })) }] };
    expect(validateStrokes(long).reasons).toContain("TOO_MANY_POINTS");
  });
  it("pressure and time are optional", () => {
    expect(validateStrokes(syntheticSignature(S, { pressure: true, time: true })).ok).toBe(true);
    expect(validateStrokes(syntheticSignature(S)).ok).toBe(true);
  });
});

describe("normalisation and digest", () => {
  it("is independent of the surface size (same drawing at 2x gives the same digest)", () => {
    const a = syntheticSignature({ width: 600, height: 200 });
    const b: StrokeCapture = { surface: { width: 1200, height: 400 }, strokes: a.strokes.map((s) => ({ points: s.points.map((p) => ({ x: p.x * 2, y: p.y * 2 })) })) };
    expect(strokeDigest(a)).toBe(strokeDigest(b));
  });
  it("changes when the drawing changes, and is a 64 character hex digest", () => {
    const a = syntheticSignature(S);
    const b = syntheticSignature(S, { strokes: 3 });
    expect(strokeDigest(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(strokeDigest(a)).not.toBe(strokeDigest(b));
  });
  it("does NOT mirror coordinates (a drawn signature is a physical movement, also in right-to-left screens)", () => {
    const n = normalizeStrokes({ surface: S, strokes: [{ points: [{ x: 60, y: 20 }, { x: 540, y: 180 }] }] });
    expect(n.strokes[0].points[0].x).toBeCloseTo(0.1, 4);
    expect(n.strokes[0].points[1].x).toBeCloseTo(0.9, 4);
  });
  it("clamps jitter inside the tolerance and refuses structurally invalid captures", () => {
    const n = normalizeStrokes({ surface: S, strokes: [{ points: [{ x: -1, y: 201 }] }] });
    expect(n.strokes[0].points[0]).toEqual({ x: 0, y: 1 });
    expect(() => normalizeStrokes({ surface: S, strokes: [{ points: [{ x: 5000, y: 1 }] }] })).toThrow(SignatureError);
  });
});

describe("recorder behind the surface port", () => {
  it("records what a fake surface plays and returns a deep copy", () => {
    const rec = new StrokeRecorder(S);
    const surface = new FakeSurface();
    const handle = surface.mount(rec, S);
    surface.play(syntheticSignature(S));
    expect(rec.validate().ok).toBe(true);
    const c1 = rec.capture(); c1.strokes[0].points[0].x = 9999;
    expect(rec.capture().strokes[0].points[0].x).not.toBe(9999);
    handle.unmount();
    expect(surface.mounted).toBe(false);
  });
  it("undo, clear and an open stroke", () => {
    const rec = new StrokeRecorder(S);
    rec.begin(1, 1); rec.move(2, 2);
    expect(() => rec.capture()).toThrow(SignatureError);
    rec.end(); expect(rec.isEmpty).toBe(false);
    rec.begin(5, 5); rec.move(9, 9); rec.end();
    rec.undoLastStroke(); expect(rec.capture().strokes).toHaveLength(1);
    rec.clear(); expect(rec.isEmpty).toBe(true);
    expect(rec.move(1, 1)).toBe(false);
  });
  it("stops accepting points past the limit and reports it", () => {
    const rec = new StrokeRecorder(S, { ...DEFAULT_INK_POLICY, maxPointsPerStroke: 10 });
    rec.begin(0, 0);
    let refused = 0;
    for (let i = 1; i < 30; i++) if (!rec.move(i, i)) refused++;
    rec.end();
    expect(refused).toBeGreaterThan(0);
    expect(rec.validate().reasons).toContain("TOO_MANY_POINTS");
  });
  it("never prints or serialises its strokes", () => {
    const rec = recorderFor(syntheticSignature(S, { pressure: true }));
    const x = String(syntheticSignature(S).strokes[0].points[3].x);
    for (const out of [JSON.stringify(rec), String(rec), `${rec}`, util.inspect(rec, { depth: 5 }), util.format("%o", rec), JSON.stringify({ wrapper: rec })]) {
      expect(out).toMatch(/redacted/);
      expect(out).not.toContain(`"x":${x}`);
      expect(out).not.toMatch(/"points"|"strokes"/);
    }
  });
  it("wipe drops everything", () => {
    const rec = recorderFor(syntheticSignature(S));
    rec.wipe();
    expect(rec.isEmpty).toBe(true);
    expect(rec.capture().strokes).toEqual([]);
  });
  it("refuses a bad surface", () => { expect(() => new StrokeRecorder({ width: -1, height: 1 })).toThrow(SignatureError); });
});
