// Accessibility constants shared by the Business app's primitives (W236 M-01, M-08). Pure: no React Native imports, so tests can pin them.

/** Minimum touch target in dp/pt: Apple HIG 44, Material 48 (W236 M-08). Web follows iOS. */
export const touchMinFor = (os: string): number => (os === "android" ? 48 : 44);

/**
 * Largest OS text-size multiplier each text variant honours (W236 M-01). Body copy follows the OS up to 2x (Android 200%, iOS AX sizes);
 * headings and chrome stop earlier so a 34 pt title or a one-line badge cannot push the layout off screen. Clinical values live in body/small
 * and are never truncated by these caps: only the growth stops, the text still wraps.
 */
export const TEXT_SCALE_CAP = { large: 1.3, display: 1.3, title: 1.5, h2: 1.6, body: 2, small: 2, caption: 1.6, label: 1.6 } as const;
export type TextVariant = keyof typeof TEXT_SCALE_CAP;
/** Cap for single-line chrome (button labels, badges): they ellipsize instead of wrapping, so they must not outgrow their box. */
export const CHROME_SCALE_CAP = 1.3;

const channel = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = (hex: string): number => {
  const h = hex.replace("#", ""); const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  return 0.2126 * channel(parseInt(f.slice(0, 2), 16)) + 0.7152 * channel(parseInt(f.slice(2, 4), 16)) + 0.0722 * channel(parseInt(f.slice(4, 6), 16));
};
/** WCAG 2.x contrast ratio of two opaque `#rgb`/`#rrggbb` colours (1 to 21). */
export const contrastRatio = (a: string, b: string): number => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
