/**
 * Image kinds. `clinical` covers every clinical image (photographs of wounds, skin, dental or aesthetic findings, scans, DICOM, calibrated captures):
 * pixels are never altered by an accessibility adaptation. Unknown kinds are treated as clinical.
 */
export type ImageKind = "clinical" | "ui" | "decorative";
export const KNOWN_IMAGE_TREATMENTS = ["invert", "grayscale", "contrast", "brightness", "saturate", "sepia", "hue-rotate", "blur", "sharpen", "tint", "opacity"] as const;
export type ImageTreatment = (typeof KNOWN_IMAGE_TREATMENTS)[number];
const KNOWN: ReadonlySet<string> = new Set(KNOWN_IMAGE_TREATMENTS);

/**
 * Which pixel treatments (for high contrast, dark mode and the like) may be applied. Clinical images get none: viewing aids such as zoom, pan or an
 * overlay drawn on top are not treatments and stay with the viewer. Names the package does not know are refused for every kind.
 */
export function resolveImageTreatment(kind: ImageKind, requested: readonly string[]): { allowed: string[]; refused: string[] } {
  const clinical = kind !== "ui" && kind !== "decorative";
  const allowed: string[] = []; const refused: string[] = [];
  for (const t of requested) {
    if (allowed.includes(t) || refused.includes(t)) continue;
    (clinical || !KNOWN.has(t) ? refused : allowed).push(t);
  }
  return { allowed, refused };
}

export type ImageA11yProps =
  | { accessible: false; importantForAccessibility: "no-hide-descendants"; accessibilityElementsHidden: true }
  | { accessible: true; accessibilityRole: "image"; accessibilityLabel: string };
export type ImageA11yResult = { ok: true; props: ImageA11yProps } | { ok: false; reason: "alt-required" | "decorative-with-alt" };

/** SC 1.1.1: informative images need a text alternative, decorative images are hidden from assistive technology and cannot carry one. */
export function imageA11yProps(input: { kind: ImageKind; alt?: string }): ImageA11yResult {
  const alt = typeof input.alt === "string" ? input.alt.trim() : "";
  if (input.kind === "decorative") return alt ? { ok: false, reason: "decorative-with-alt" } : { ok: true, props: { accessible: false, importantForAccessibility: "no-hide-descendants", accessibilityElementsHidden: true } };
  if (!alt) return { ok: false, reason: "alt-required" };
  return { ok: true, props: { accessible: true, accessibilityRole: "image", accessibilityLabel: alt } };
}
