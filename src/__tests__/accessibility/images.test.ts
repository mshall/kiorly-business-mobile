import { resolveImageTreatment, imageA11yProps, KNOWN_IMAGE_TREATMENTS } from "../../../packages/accessibility/src";

describe("clinical imagery is never transformed", () => {
  it("every treatment is refused for clinical images, zoom and pan are not treatments", () => {
    const r = resolveImageTreatment("clinical", [...KNOWN_IMAGE_TREATMENTS]);
    expect(r.allowed).toEqual([]); expect(r.refused).toEqual([...KNOWN_IMAGE_TREATMENTS]);
    expect(KNOWN_IMAGE_TREATMENTS).not.toContain("zoom"); expect(KNOWN_IMAGE_TREATMENTS).not.toContain("pan");
  });
  it("unknown treatment names are refused for clinical images too", () => { expect(resolveImageTreatment("clinical", ["denoise"]).refused).toEqual(["denoise"]); });
  it("ui images may be adapted for high contrast", () => {
    expect(resolveImageTreatment("ui", ["invert", "contrast"])).toEqual({ allowed: ["invert", "contrast"], refused: [] });
    expect(resolveImageTreatment("decorative", ["grayscale"]).allowed).toEqual(["grayscale"]);
  });
  it("unknown names are refused for every kind, duplicates collapse", () => { expect(resolveImageTreatment("ui", ["rm -rf", "invert", "invert"])).toEqual({ allowed: ["invert"], refused: ["rm -rf"] }); });
  it("invalid kind is treated as clinical (safest)", () => { expect(resolveImageTreatment("weird" as never, ["invert"]).allowed).toEqual([]); });
});

describe("imageA11yProps", () => {
  it("decorative images are hidden from assistive technology", () => { expect(imageA11yProps({ kind: "decorative" })).toEqual({ ok: true, props: { accessible: false, importantForAccessibility: "no-hide-descendants", accessibilityElementsHidden: true } }); });
  it("ui and clinical images need non-empty alt text", () => {
    expect(imageA11yProps({ kind: "clinical" })).toEqual({ ok: false, reason: "alt-required" });
    expect(imageA11yProps({ kind: "ui", alt: "   " })).toEqual({ ok: false, reason: "alt-required" });
    expect(imageA11yProps({ kind: "clinical", alt: " Left wrist, anterior view " })).toEqual({ ok: true, props: { accessible: true, accessibilityRole: "image", accessibilityLabel: "Left wrist, anterior view" } });
  });
  it("a decorative image cannot carry alt text", () => { expect(imageA11yProps({ kind: "decorative", alt: "x" })).toEqual({ ok: false, reason: "decorative-with-alt" }); });
});
