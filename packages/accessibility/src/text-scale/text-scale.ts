/**
 * Largest OS text-size multiplier each text variant honours (same values as the staff app theme, W236 M-01). Body copy follows the OS up to 2x;
 * headings and chrome stop earlier so a large title or a one-line badge cannot push the layout off screen.
 */
export const TEXT_SCALE_CAP = { large: 1.3, display: 1.3, title: 1.5, h2: 1.6, body: 2, small: 2, caption: 1.6, label: 1.6 } as const;
/** Cap for single-line chrome (button labels, badges): they ellipsize instead of wrapping. */
export const CHROME_SCALE_CAP = 1.3;
/** WCAG SC 1.4.10 reflow: content must work at 320 CSS px wide without two-dimensional scrolling. */
export const REFLOW_MIN_WIDTH = 320;

export type TextVariant = keyof typeof TEXT_SCALE_CAP | "chrome";
const MIN_SCALE = 0.5;

export function clampTextScale(osScale: number, variant: TextVariant): number {
  const s = Number.isFinite(osScale) ? osScale : 1;
  const cap = variant === "chrome" ? CHROME_SCALE_CAP : TEXT_SCALE_CAP[variant];
  return Math.min(Math.max(s, MIN_SCALE), cap);
}

/** Font size after the OS scale and the variant cap, rounded to half a point. */
export function scaledFontSize(base: number, osScale: number, variant: TextVariant): number {
  return Math.round(base * clampTextScale(osScale, variant) * 2) / 2;
}

export type FontScaleBand = "default" | "large" | "xlarge" | "max";
/** Bands for layout decisions (fewer columns, stacked rows). */
export function fontScaleBand(scale: number): FontScaleBand {
  const s = Number.isFinite(scale) ? scale : 1;
  return s >= 2 ? "max" : s >= 1.6 ? "xlarge" : s >= 1.3 ? "large" : "default";
}

export type TruncationKind = "clinical-value" | "body" | "label" | "chrome";
export type TruncationPolicy = "never-truncate" | "wrap" | "ellipsize";
/** Clinical values (doses, results, allergies) are never cut; body and labels wrap; only single-line chrome may ellipsize. */
export function truncationPolicy(kind: TruncationKind): TruncationPolicy {
  return kind === "clinical-value" ? "never-truncate" : kind === "chrome" ? "ellipsize" : "wrap";
}
