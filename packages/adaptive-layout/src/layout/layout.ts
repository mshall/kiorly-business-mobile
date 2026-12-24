import { heightClass, orientationOf, widthClass, type Orientation, type SizeClass } from "../breakpoints";
import { assignSplit, normalizeFold, splitAtHinge, type FoldState, type Rect } from "../fold";
import type { Direction } from "../rtl";
import { normalizeMetrics } from "../window";

export const MIN_PANE_WIDTH = 280;
export const LIST_PANE_MAX_WIDTH = 400;
export type Navigation = "bottom-bar" | "rail" | "drawer";
export type PaneMode = "single" | "two-pane";

export const navigationFor = (w: SizeClass): Navigation => (w === "expanded" ? "drawer" : w === "medium" ? "rail" : "bottom-bar");

export interface LayoutInput {
  /** The content area (not the screen) in dp / CSS px. */
  readonly window: { readonly width: number; readonly height: number; readonly fontScale?: number };
  readonly fontScale?: number;
  readonly fold?: FoldState | { posture: string; hinge?: unknown };
  readonly dir?: Direction;
  /** Kill switch value (`kuxf.adaptive_layout`); only an explicit `false` turns adaptation off. */
  readonly enabled?: boolean | null;
}
export interface LayoutDecision {
  readonly adaptive: boolean;
  readonly mode: PaneMode;
  readonly navigation: Navigation;
  readonly widthClass: SizeClass;
  readonly heightClass: SizeClass;
  readonly orientation: Orientation;
  readonly direction: Direction;
  /** Width of the list pane when two panes sit side by side without a hinge. */
  readonly listWidth?: number;
  /** Panes either side of a usable hinge (list and detail, direction aware). */
  readonly split?: { readonly list: Rect; readonly detail: Rect };
}

/**
 * Pure layout decision. Phone widths are one pane with a bottom bar. Wider windows are two panes (list and detail) with a rail or a drawer, unless the text is
 * so large that two panes would not fit (OS scale of 1.6 or more below 840 wide). A half-opened or flat foldable with a hinge gets one pane on each side of
 * the hinge when both stay at least 280 wide (or high); nothing is placed under the hinge. Invalid window metrics give the phone layout.
 */
export function paneLayout(input: LayoutInput): LayoutDecision {
  const m = normalizeMetrics({ ...input.window, ...(input.fontScale !== undefined ? { fontScale: input.fontScale } : {}) });
  const dir: Direction = input.dir === "rtl" ? "rtl" : "ltr";
  const wc = widthClass(m.width); const hc = heightClass(m.height);
  const base = { adaptive: true, widthClass: wc, heightClass: hc, orientation: orientationOf(m), direction: dir } as const;
  const fold = normalizeFold(input.fold);
  if ((fold.posture === "half-opened" || fold.posture === "flat") && fold.hinge) {
    const s = splitAtHinge(m, fold.hinge);
    const axis = fold.hinge.orientation;
    if (s && [s.first, s.second].every((r) => (axis === "vertical" ? r.width : r.height) >= MIN_PANE_WIDTH)) {
      return { ...base, mode: "two-pane", navigation: navigationFor(wc), split: assignSplit(s, axis, dir) };
    }
  }
  const bigText = m.fontScale >= 1.6 && wc !== "expanded";
  if (wc === "compact" || bigText) return { ...base, mode: "single", navigation: navigationFor(wc) };
  const fraction = wc === "medium" ? 0.4 : 0.33;
  const listWidth = Math.min(LIST_PANE_MAX_WIDTH, Math.max(MIN_PANE_WIDTH, Math.round(m.width * fraction)));
  return { ...base, mode: "two-pane", navigation: navigationFor(wc), listWidth };
}

/** `paneLayout` behind the kill switch: OFF is the existing phone layout on every window (single pane, bottom bar, no split). */
export function resolveLayout(input: LayoutInput): LayoutDecision {
  const d = paneLayout(input);
  if (input.enabled === false) return { adaptive: false, mode: "single", navigation: "bottom-bar", widthClass: d.widthClass, heightClass: d.heightClass, orientation: d.orientation, direction: d.direction };
  return d;
}
