import { TEXT_SCALE_CAP, CHROME_SCALE_CAP, clampTextScale, scaledFontSize, fontScaleBand, truncationPolicy, REFLOW_MIN_WIDTH } from "../../../packages/accessibility/src";
import { TEXT_SCALE_CAP as BIZ_CAP, CHROME_SCALE_CAP as BIZ_CHROME } from "../../theme/a11y";

describe("text scale", () => {
  it("ORACLE: caps equal the staff app theme", () => { expect(TEXT_SCALE_CAP).toEqual(BIZ_CAP); expect(CHROME_SCALE_CAP).toBe(BIZ_CHROME); });
  it("clamps to the cap of the variant", () => {
    expect(clampTextScale(3, "title")).toBe(1.5);
    expect(clampTextScale(3, "body")).toBe(2);
    expect(clampTextScale(1.2, "body")).toBe(1.2);
    expect(clampTextScale(2.4, "chrome")).toBe(CHROME_SCALE_CAP);
  });
  it("honours a smaller OS scale and floors at 0.5", () => { expect(clampTextScale(0.85, "body")).toBe(0.85); expect(clampTextScale(0.1, "body")).toBe(0.5); });
  it("non-finite input means 1", () => { for (const v of [Number.NaN, Infinity, -Infinity, undefined as unknown as number]) expect(clampTextScale(v, "body")).toBe(1); });
  it("scaledFontSize rounds to a half point and never returns less than the base at scale 1", () => {
    expect(scaledFontSize(16, 1, "body")).toBe(16);
    expect(scaledFontSize(16, 1.33, "body")).toBe(21.5);
    expect(scaledFontSize(34, 2, "large")).toBeCloseTo(44.2, 0);
  });
  it("bands for adaptive decisions", () => {
    expect([1, 1.29, 1.3, 1.59, 1.6, 1.99, 2, 3].map(fontScaleBand)).toEqual(["default", "default", "large", "large", "xlarge", "xlarge", "max", "max"]);
  });
  it("clinical values and body text are never ellipsized", () => {
    expect(truncationPolicy("clinical-value")).toBe("never-truncate");
    expect(truncationPolicy("body")).toBe("wrap");
    expect(truncationPolicy("chrome")).toBe("ellipsize");
    expect(truncationPolicy("label")).toBe("wrap");
  });
  it("reflow width constant is 320 (SC 1.4.10)", () => { expect(REFLOW_MIN_WIDTH).toBe(320); });
});
