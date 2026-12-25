import { formatMaskInput, toLatinDigits, MAX_MASK_LENGTH, MAX_MASK_INPUT_LENGTH } from "../../../packages/smart-forms/src";
import { toAsciiDigits } from "../../../packages/search/src/normalize/arabic";

describe("Latin digit normalization", () => {
  it("maps Arabic-Indic, Extended Arabic-Indic and fullwidth digits to ASCII 0-9", () => {
    expect(toLatinDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(toLatinDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
    expect(toLatinDigits("０１２３４５６７８９")).toBe("0123456789");
    expect(toLatinDigits("a١b۲c3")).toBe("a1b2c3");
  });

  it("matches @kiorly/search toAsciiDigits exactly on digit-script strings (oracle parity)", () => {
    const samples = ["0123456789", "٠١٢٣٤٥٦٧٨٩", "۰۱۲۳۴۵۶۷۸۹", "０１２３４５６７８９", "٤٥-٦۷۹ ８", "٣٢١٤"];
    for (const s of samples) expect(toLatinDigits(s)).toBe(toAsciiDigits(s));
  });

  it("keeps Latin digits in formatted output regardless of input script", () => {
    const r = formatMaskInput("999-999", "٠١٢٣٤٥");
    expect(r.formatted).toBe("012-345");
    expect(r.formatted).not.toMatch(/[٠-٩۰-۹]/);
  });
});

describe("input masks", () => {
  it("extracts and formats 9 (digit), A (letter), * (alphanumeric) tokens", () => {
    expect(formatMaskInput("99-99", "1 2 3 4").extracted).toBe("1234");
    const letters = formatMaskInput("AA 99", "aB34");
    expect(letters.formatted).toBe("aB 34");
    const alnum = formatMaskInput("**", "a١-");
    expect(alnum.extracted).toBe("a1");
  });

  it("skips literals present in pasted input without duplicating them", () => {
    const r = formatMaskInput("99-99", "12-34");
    expect(r.formatted).toBe("12-34");
    expect(r.complete).toBe(true);
    expect(r.overflow).toBe(false);
  });

  it("reports partial input as complete=false, valid=true and never appends dangling separators", () => {
    const r = formatMaskInput("999-999", "12");
    expect(r.formatted).toBe("12");
    expect(r.complete).toBe(false);
    expect(r.valid).toBe(true);
    expect(r.overflow).toBe(false);
  });

  it("flags overflow explicitly instead of silently dropping extra digits", () => {
    const r = formatMaskInput("99", "12345");
    expect(r.formatted).toBe("12");
    expect(r.overflow).toBe(true);
    expect(r.valid).toBe(false);
    expect(r.complete).toBe(true);
  });

  it("flags letters in a digit-only mask as overflow (invalid), not silently dropped", () => {
    const r = formatMaskInput("999", "1a2");
    expect(r.formatted).toBe("12");
    expect(r.overflow).toBe(true);
    expect(r.valid).toBe(false);
  });

  it("rejects invalid masks (control chars, oversized) and caps input scan length", () => {
    expect(() => formatMaskInput("99\n99", "1234")).toThrow(/SMART_FORMS_INVALID_MASK/);
    expect(() => formatMaskInput("9".repeat(MAX_MASK_LENGTH + 1), "123")).toThrow(/SMART_FORMS_INVALID_MASK/);
    const r = formatMaskInput("99", "x".repeat(MAX_MASK_INPUT_LENGTH + 50));
    expect(r.overflow).toBe(true);
    expect(r.formatted.length).toBeLessThanOrEqual(2);
  });

  it("keeps Arabic letters in logical order (no RTL mirroring inside values)", () => {
    const r = formatMaskInput("AAAA", "دواء");
    expect(r.extracted).toBe("دواء");
    expect(r.formatted).toBe("دواء");
    expect(r.overflow).toBe(false);
  });

  it("runs in linear-bounded time on long inputs near the cap", () => {
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) formatMaskInput("999-999-999-999", "١٢٣-٤٥٦-٧٨٩-٠١٢");
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
