import type { Direction } from "../rtl";

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export type HingeOrientation = "vertical" | "horizontal";
export interface Hinge extends Rect { readonly orientation: HingeOrientation }
export type FoldPosture = "flat" | "half-opened" | "folded" | "unknown";
export interface FoldState { readonly posture: FoldPosture; readonly hinge?: Hinge }
/** Absence of information is `unknown`, never a guess. Foldable behaviour has no device evidence yet (UNVERIFIED). */
export const UNKNOWN_FOLD: FoldState = { posture: "unknown" };

export interface FoldPort {
  read(): Promise<FoldState>;
  subscribe?(cb: (s: FoldState) => void): () => void;
}
export const fallbackFoldPort: FoldPort = { read: async () => UNKNOWN_FOLD };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const POSTURES: readonly string[] = ["flat", "half-opened", "folded", "unknown"];

export function normalizeFold(input: unknown): FoldState {
  if (typeof input !== "object" || input === null) return UNKNOWN_FOLD;
  const s = input as { posture?: unknown; hinge?: unknown };
  if (typeof s.posture !== "string" || !POSTURES.includes(s.posture)) return UNKNOWN_FOLD;
  const posture = s.posture as FoldPosture;
  const h = s.hinge as Partial<Record<keyof Hinge, unknown>> | null | undefined;
  if (h && typeof h === "object" && num(h.x) && num(h.y) && num(h.width) && num(h.height) && (h.orientation === "vertical" || h.orientation === "horizontal")) {
    return { posture, hinge: { x: h.x, y: h.y, width: h.width, height: h.height, orientation: h.orientation } };
  }
  return { posture };
}

/** The two regions either side of the hinge, so no content sits under it. `null` when the hinge is invalid, outside the window or touches an edge. */
export function splitAtHinge(win: { width: number; height: number }, hinge: Hinge): { first: Rect; second: Rect } | null {
  if (![win.width, win.height, hinge.x, hinge.y, hinge.width, hinge.height].every(num) || hinge.width < 0 || hinge.height < 0) return null;
  if (hinge.orientation === "vertical") {
    const first = hinge.x; const second = win.width - hinge.x - hinge.width;
    if (first <= 0 || second <= 0) return null;
    return { first: { x: 0, y: 0, width: first, height: win.height }, second: { x: hinge.x + hinge.width, y: 0, width: second, height: win.height } };
  }
  if (hinge.orientation === "horizontal") {
    const first = hinge.y; const second = win.height - hinge.y - hinge.height;
    if (first <= 0 || second <= 0) return null;
    return { first: { x: 0, y: 0, width: win.width, height: first }, second: { x: 0, y: hinge.y + hinge.height, width: win.width, height: second } };
  }
  return null;
}

/** List and detail panes for a split. Side by side, the list takes the start side (right in RTL); stacked, the list is on top in both directions. */
export function assignSplit(split: { first: Rect; second: Rect }, axis: HingeOrientation, dir: Direction): { list: Rect; detail: Rect } {
  return axis === "vertical" && dir === "rtl" ? { list: split.second, detail: split.first } : { list: split.first, detail: split.second };
}
