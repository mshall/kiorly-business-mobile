import { SignatureError, fail } from "./errors";
import { HASH_DOMAIN, hashRecord } from "./canonical";

/**
 * Signature stroke capture MODEL. Coordinates are physical surface pixels, origin top-left, x to the right, y down. They are NEVER mirrored for right-to-left
 * locales: the person draws on a physical surface, so the data is stored as drawn. Only the surrounding layout mirrors (see `layoutHints` in i18n).
 * Strokes are personal biometric-adjacent data: nothing in this package logs them, the recorder redacts itself when printed or serialised, and a receipt keeps
 * only a digest and counts, never the points.
 */
export interface StrokePoint { x: number; y: number; /** milliseconds since the first point of the capture (optional) */ t?: number; /** 0..1 (optional, all points or none) */ p?: number }
export interface Stroke { points: StrokePoint[] }
export interface Surface { width: number; height: number }
export interface StrokeCapture { surface: Surface; strokes: Stroke[] }

/** Starting values, not measured on devices (UNVERIFIED): tune with device evidence per platform. Ratios are relative to the surface. */
export interface InkPolicy {
  minStrokes: number; minPoints: number;
  /** total path length divided by surface width */ minPathLengthRatio: number;
  minBBoxWidthRatio: number; minBBoxHeightRatio: number;
  maxStrokes: number; maxPointsPerStroke: number; maxTotalPoints: number;
  /** points may lie this many pixels outside the surface (touch jitter) before the capture is rejected; inside this margin they are clamped */ boundsTolerancePx: number;
}
export const DEFAULT_INK_POLICY: Readonly<InkPolicy> = Object.freeze({
  minStrokes: 1, minPoints: 8, minPathLengthRatio: 0.3, minBBoxWidthRatio: 0.1, minBBoxHeightRatio: 0.03,
  maxStrokes: 64, maxPointsPerStroke: 2000, maxTotalPoints: 8000, boundsTolerancePx: 2,
});

export const INK_REASONS = [
  "BAD_SURFACE", "NON_FINITE", "OUT_OF_BOUNDS", "PRESSURE_INCONSISTENT", "PRESSURE_RANGE", "TIME_INCONSISTENT", "TIME_NOT_MONOTONIC",
  "TOO_MANY_STROKES", "TOO_MANY_POINTS", "TOO_FEW_STROKES", "TOO_FEW_POINTS", "TOO_SHORT", "TOO_NARROW", "TOO_FLAT",
] as const;
export type InkReason = (typeof INK_REASONS)[number];

export interface BBox { minX: number; minY: number; maxX: number; maxY: number }
export interface InkMetrics { strokeCount: number; pointCount: number; pathLength: number; pathLengthRatio: number; bbox: BBox | null; bboxWidthRatio: number; bboxHeightRatio: number }
export interface InkValidation { ok: boolean; reasons: InkReason[]; metrics: InkMetrics }

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export function validateStrokes(capture: StrokeCapture, policy: Readonly<InkPolicy> = DEFAULT_INK_POLICY): InkValidation {
  const reasons = new Set<InkReason>();
  const empty: InkMetrics = { strokeCount: 0, pointCount: 0, pathLength: 0, pathLengthRatio: 0, bbox: null, bboxWidthRatio: 0, bboxHeightRatio: 0 };
  const s = capture?.surface;
  if (!s || !finite(s.width) || !finite(s.height) || s.width <= 0 || s.height <= 0) return { ok: false, reasons: ["BAD_SURFACE"], metrics: empty };
  const strokes = Array.isArray(capture.strokes) ? capture.strokes : [];
  if (strokes.length > policy.maxStrokes) reasons.add("TOO_MANY_STROKES");
  let points = 0, length = 0, withP = 0, withT = 0, lastT = -Infinity;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const tol = policy.boundsTolerancePx;
  for (const st of strokes) {
    const pts = Array.isArray(st?.points) ? st.points : [];
    if (pts.length > policy.maxPointsPerStroke) reasons.add("TOO_MANY_POINTS");
    let prev: StrokePoint | null = null;
    for (const p of pts) {
      points++;
      if (!finite(p?.x) || !finite(p?.y)) { reasons.add("NON_FINITE"); prev = null; continue; }
      if (p.x < -tol || p.y < -tol || p.x > s.width + tol || p.y > s.height + tol) reasons.add("OUT_OF_BOUNDS");
      if (p.p !== undefined) { withP++; if (!finite(p.p) || p.p < 0 || p.p > 1) reasons.add("PRESSURE_RANGE"); }
      if (p.t !== undefined) { withT++; if (!finite(p.t) || p.t < 0) reasons.add("TIME_NOT_MONOTONIC"); else { if (p.t < lastT) reasons.add("TIME_NOT_MONOTONIC"); lastT = p.t; } }
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
      if (prev) length += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
    }
  }
  if (points > policy.maxTotalPoints) reasons.add("TOO_MANY_POINTS");
  if (withP !== 0 && withP !== points) reasons.add("PRESSURE_INCONSISTENT");
  if (withT !== 0 && withT !== points) reasons.add("TIME_INCONSISTENT");
  const nonEmpty = strokes.filter((x) => Array.isArray(x?.points) && x.points.length > 0).length;
  if (nonEmpty < policy.minStrokes) reasons.add("TOO_FEW_STROKES");
  if (points < policy.minPoints) reasons.add("TOO_FEW_POINTS");
  const bbox: BBox | null = points > 0 && Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
  const metrics: InkMetrics = {
    strokeCount: nonEmpty, pointCount: points, pathLength: length, pathLengthRatio: length / s.width, bbox,
    bboxWidthRatio: bbox ? (bbox.maxX - bbox.minX) / s.width : 0, bboxHeightRatio: bbox ? (bbox.maxY - bbox.minY) / s.height : 0,
  };
  if (metrics.pathLengthRatio < policy.minPathLengthRatio) reasons.add("TOO_SHORT");
  if (metrics.bboxWidthRatio < policy.minBBoxWidthRatio) reasons.add("TOO_NARROW");
  if (metrics.bboxHeightRatio < policy.minBBoxHeightRatio) reasons.add("TOO_FLAT");
  return { ok: reasons.size === 0, reasons: INK_REASONS.filter((r) => reasons.has(r)), metrics };
}

export interface NormalizedStroke { points: Array<{ x: number; y: number; t?: number; p?: number }> }
export interface NormalizedStrokes { v: 1; strokes: NormalizedStroke[] }
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
const r3 = (n: number) => Math.round(n * 1e3) / 1e3;
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** Surface independent form: x and y divided by the surface size (clamped to 0..1, 4 decimals), pressure 3 decimals, time whole milliseconds. Throws INK_INVALID when the capture is not structurally valid. */
export function normalizeStrokes(capture: StrokeCapture, policy: Readonly<InkPolicy> = DEFAULT_INK_POLICY): NormalizedStrokes {
  const structural = validateStrokes(capture, { ...policy, minStrokes: 0, minPoints: 0, minPathLengthRatio: 0, minBBoxWidthRatio: 0, minBBoxHeightRatio: 0 });
  if (!structural.ok) return fail("INK_INVALID");
  const { width, height } = capture.surface;
  return {
    v: 1,
    strokes: capture.strokes.filter((st) => st.points.length > 0).map((st) => ({
      points: st.points.map((p) => ({ x: r4(clamp01(p.x / width)), y: r4(clamp01(p.y / height)), ...(p.t !== undefined ? { t: Math.round(p.t) } : {}), ...(p.p !== undefined ? { p: r3(p.p) } : {}) })),
    })),
  };
}

/** SHA-256 over the canonical normalised strokes (domain separated). Evidence that a particular drawing existed; it is not the drawing and cannot rebuild it. */
export const strokeDigest = (capture: StrokeCapture, policy: Readonly<InkPolicy> = DEFAULT_INK_POLICY): string => hashRecord(HASH_DOMAIN.strokes, normalizeStrokes(capture, policy));

/** Sink the drawing surface feeds. `StrokeRecorder` implements it. */
export interface StrokeSink {
  begin(x: number, y: number, t?: number, p?: number): boolean;
  move(x: number, y: number, t?: number, p?: number): boolean;
  end(): void;
}

const REDACTED = "[StrokeRecorder redacted]";

/** Records strokes from a surface. Strokes are held in private fields and the object prints and serialises as a redaction marker, so a stray log line or JSON dump cannot leak them. */
export class StrokeRecorder implements StrokeSink {
  readonly #surface: Surface;
  readonly #policy: Readonly<InkPolicy>;
  #strokes: StrokePoint[][] = [];
  #open = false;
  #total = 0;
  #overflow = false;

  constructor(surface: Surface, policy: Readonly<InkPolicy> = DEFAULT_INK_POLICY) {
    if (!finite(surface?.width) || !finite(surface?.height) || surface.width <= 0 || surface.height <= 0) throw new SignatureError("INK_INVALID");
    this.#surface = { width: surface.width, height: surface.height };
    this.#policy = policy;
  }

  begin(x: number, y: number, t?: number, p?: number): boolean {
    if (this.#open) this.end();
    if (this.#strokes.length >= this.#policy.maxStrokes) { this.#overflow = true; return false; }
    this.#strokes.push([]); this.#open = true;
    return this.#push(x, y, t, p);
  }
  move(x: number, y: number, t?: number, p?: number): boolean {
    if (!this.#open) return false;
    return this.#push(x, y, t, p);
  }
  end(): void {
    if (!this.#open) return;
    this.#open = false;
    if (this.#strokes[this.#strokes.length - 1].length === 0) this.#strokes.pop();
  }
  #push(x: number, y: number, t?: number, p?: number): boolean {
    const cur = this.#strokes[this.#strokes.length - 1];
    if (cur.length >= this.#policy.maxPointsPerStroke || this.#total >= this.#policy.maxTotalPoints) { this.#overflow = true; return false; }
    const last = cur[cur.length - 1];
    if (last && last.x === x && last.y === y && finite(x) && finite(y)) return true; // an identical repeated sample adds nothing
    cur.push({ x, y, ...(t !== undefined ? { t } : {}), ...(p !== undefined ? { p } : {}) });
    this.#total++;
    return true;
  }

  undoLastStroke(): void { this.end(); this.#strokes.pop(); this.#recount(); this.#overflow = false; }
  clear(): void { this.#open = false; this.#strokes = []; this.#total = 0; this.#overflow = false; }
  /** Overwrites and drops every point. Call after the receipt is built: only the digest is kept. */
  wipe(): void { for (const s of this.#strokes) for (const p of s) { p.x = 0; p.y = 0; delete p.t; delete p.p; } this.clear(); }
  #recount() { this.#total = this.#strokes.reduce((n, s) => n + s.length, 0); }

  get isEmpty(): boolean { return this.#total === 0; }
  get isDrawing(): boolean { return this.#open; }
  get surface(): Surface { return { ...this.#surface }; }
  get policy(): Readonly<InkPolicy> { return this.#policy; }

  /** A deep copy of what was drawn. Throws while a stroke is still open. The caller owns the copy and must not log it. */
  capture(): StrokeCapture {
    if (this.#open) throw new SignatureError("STROKE_STATE");
    return { surface: { ...this.#surface }, strokes: this.#strokes.map((s) => ({ points: s.map((p) => ({ ...p })) })) };
  }
  validate(): InkValidation {
    const v = validateStrokes(this.capture(), this.#policy);
    if (this.#overflow && !v.reasons.includes("TOO_MANY_POINTS") && !v.reasons.includes("TOO_MANY_STROKES")) return { ...v, ok: false, reasons: [...v.reasons, "TOO_MANY_POINTS"] };
    return v;
  }

  toJSON(): { redacted: true } { return { redacted: true }; }
  toString(): string { return REDACTED; }
  [Symbol.for("nodejs.util.inspect.custom")](): string { return REDACTED; }
}

/** The drawing surface (native view, WebView canvas, web canvas, a test fake) lives behind this port; the package never imports a UI or native module. */
export interface SurfaceCapabilities { pressure: boolean; timestamps: boolean }
export interface SurfaceHandle { readonly capabilities: SurfaceCapabilities; clear(): void; unmount(): void }
export interface SignatureSurfacePort {
  readonly kind: string;
  mount(sink: StrokeSink, surface: Surface): SurfaceHandle | Promise<SurfaceHandle>;
}
