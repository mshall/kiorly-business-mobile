import { parseColor, contrastRatio, meetsContrast, isLargeText, relativeLuminance, CONTRAST_THRESHOLDS } from "../../../packages/accessibility/src";
import { contrastRatio as bizContrast } from "../../theme/a11y";

describe("parseColor", () => {
  it("parses #rgb, #rgba, #rrggbb and #rrggbbaa", () => {
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#0008")).toEqual({ r: 0, g: 0, b: 0, a: 0x88 / 255 });
    expect(parseColor("#3730A3")).toEqual({ r: 0x37, g: 0x30, b: 0xa3, a: 1 });
    expect(parseColor("#00000080")?.a).toBeCloseTo(128 / 255, 6);
  });
  it("rejects everything else instead of guessing", () => {
    for (const bad of ["", "fff", "#ff", "#fffff", "#ggg", "rgb(1,2,3)", "red", "#12345678a", " #fff"]) expect(parseColor(bad)).toBeNull();
    expect(parseColor(undefined as unknown as string)).toBeNull();
    expect(parseColor(5 as unknown as string)).toBeNull();
  });
});

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000", "#fff")).toBeCloseTo(21, 6);
    expect(contrastRatio("#fff", "#fff")).toBeCloseTo(1, 6);
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
  it("is symmetric for opaque colours", () => { expect(contrastRatio("#123456", "#fedcba")).toBeCloseTo(contrastRatio("#fedcba", "#123456")!, 10); });
  it("ORACLE: equals the staff app helper (src/theme/a11y.ts) on opaque colours", () => {
    const set = ["#000", "#fff", "#362fa2", "#0b6e4f", "#d64545", "#767676", "#eef", "#123", "#ffd166", "#1b1b1b"];
    for (const a of set) for (const b of set) expect(contrastRatio(a, b)).toBeCloseTo(bizContrast(a, b), 10);
  });
  it("composites a translucent foreground over the background", () => {
    // 50% black over white is #808080-ish grey: ratio must equal the opaque equivalent
    const half = contrastRatio("#00000080", "#ffffff")!;
    const a = 128 / 255; const g = Math.round(255 * (1 - a));
    expect(half).toBeCloseTo(contrastRatio(`#${g.toString(16).padStart(2, "0").repeat(3)}`, "#ffffff")!, 1);
    expect(half).toBeLessThan(21);
  });
  it("returns null for invalid colours and for a translucent background", () => {
    expect(contrastRatio("red", "#fff")).toBeNull();
    expect(contrastRatio("#000", "nope")).toBeNull();
    expect(contrastRatio("#000", "#ffffff80")).toBeNull();
  });
  it("relativeLuminance bounds", () => { expect(relativeLuminance("#000")).toBe(0); expect(relativeLuminance("#fff")).toBeCloseTo(1, 10); expect(relativeLuminance("bad")).toBeNull(); });
});

describe("meetsContrast (SC 1.4.3 and 1.4.11)", () => {
  it("thresholds", () => {
    expect(CONTRAST_THRESHOLDS.AA).toEqual({ normal: 4.5, large: 3, ui: 3 });
    expect(CONTRAST_THRESHOLDS.AAA).toEqual({ normal: 7, large: 4.5, ui: 3 });
  });
  it("4.5 for normal text at AA, 3 for large text and UI parts", () => {
    expect(meetsContrast("#767676", "#fff").pass).toBe(true);
    expect(meetsContrast("#777777", "#fff").pass).toBe(false);
    expect(meetsContrast("#777777", "#fff", { kind: "large" }).pass).toBe(true);
    expect(meetsContrast("#949494", "#fff", { kind: "ui" }).pass).toBe(true);
    expect(meetsContrast("#aaaaaa", "#fff", { kind: "ui" }).pass).toBe(false);
  });
  it("AAA requires 7 for normal text", () => {
    expect(meetsContrast("#767676", "#fff", { level: "AAA" }).pass).toBe(false);
    expect(meetsContrast("#595959", "#fff", { level: "AAA" }).pass).toBe(true);
  });
  it("does not round: 4.499 fails", () => {
    const r = meetsContrast("#777777", "#ffffff");
    expect(r.ratio).toBeGreaterThan(4.4); expect(r.ratio).toBeLessThan(4.5); expect(r.pass).toBe(false);
  });
  it("invalid input fails closed with a null ratio", () => {
    expect(meetsContrast("x", "#fff")).toEqual({ ratio: null, required: 4.5, pass: false });
  });
});

describe("isLargeText", () => {
  it("24 px regular or 18.66 px bold counts as large", () => {
    expect(isLargeText(24, false)).toBe(true);
    expect(isLargeText(23.9, false)).toBe(false);
    expect(isLargeText(18.66, true)).toBe(true);
    expect(isLargeText(18.5, true)).toBe(false);
    expect(isLargeText(Number.NaN, true)).toBe(false);
  });
});
