export interface Rgba { readonly r: number; readonly g: number; readonly b: number; readonly a: number }

const HEX = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`. Anything else (names, rgb(), spaces) is `null`: the caller decides, nothing is guessed. */
export function parseColor(input: string): Rgba | null {
  if (typeof input !== "string") return null;
  const m = HEX.exec(input);
  if (!m) return null;
  let h = m[1]!;
  if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

const toRgba = (c: string | Rgba): Rgba | null => (typeof c === "string" ? parseColor(c) : c);
const channel = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

/** WCAG relative luminance of an opaque colour (alpha ignored); `null` when the colour does not parse. */
export function relativeLuminance(c: string | Rgba): number | null {
  const p = toRgba(c);
  if (!p) return null;
  return 0.2126 * channel(p.r) + 0.7152 * channel(p.g) + 0.0722 * channel(p.b);
}

/**
 * WCAG contrast ratio, 1 to 21. A translucent foreground is composited over the background first. The background must be opaque:
 * what lies under a translucent background is not known here, so the answer is `null` rather than a made-up number.
 */
export function contrastRatio(fg: string | Rgba, bg: string | Rgba): number | null {
  const f = toRgba(fg); const b = toRgba(bg);
  if (!f || !b || b.a !== 1) return null;
  const mix = (x: number, y: number) => f.a * x + (1 - f.a) * y;
  const lf = relativeLuminance({ r: mix(f.r, b.r), g: mix(f.g, b.g), b: mix(f.b, b.b), a: 1 });
  const lb = relativeLuminance(b);
  if (lf === null || lb === null) return null;
  const [hi, lo] = lf >= lb ? [lf, lb] : [lb, lf];
  return (hi + 0.05) / (lo + 0.05);
}

export type ContrastLevel = "AA" | "AAA";
/** `normal` text, `large` text, `ui` = SC 1.4.11 component boundaries, icons and focus indicators (3:1 at both levels). */
export type ContrastKind = "normal" | "large" | "ui";
export const CONTRAST_THRESHOLDS = {
  AA: { normal: 4.5, large: 3, ui: 3 },
  AAA: { normal: 7, large: 4.5, ui: 3 },
} as const;

export interface ContrastResult { readonly ratio: number | null; readonly required: number; readonly pass: boolean }

/** No rounding: 4.499 fails 4.5. Invalid input fails closed (`ratio: null`, `pass: false`). */
export function meetsContrast(fg: string | Rgba, bg: string | Rgba, opts: { level?: ContrastLevel; kind?: ContrastKind } = {}): ContrastResult {
  const required = CONTRAST_THRESHOLDS[opts.level ?? "AA"][opts.kind ?? "normal"];
  const ratio = contrastRatio(fg, bg);
  return { ratio, required, pass: ratio !== null && ratio >= required };
}

/** Large text per WCAG: 18 pt (24 px) regular or 14 pt (18.66 px) bold, sizes in CSS px / dp. */
export function isLargeText(sizePx: number, bold: boolean): boolean {
  if (!Number.isFinite(sizePx)) return false;
  return bold ? sizePx >= 18.66 : sizePx >= 24;
}
