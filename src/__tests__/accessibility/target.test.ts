import { MIN_TARGET_SIZE_AA, MIN_TARGET_SIZE_AAA, platformTargetMin, checkTargetSize, findTargetViolations } from "../../../packages/accessibility/src";
import { touchMinFor } from "../../theme/a11y";

describe("target size", () => {
  it("constants follow SC 2.5.8 (24) and SC 2.5.5 (44)", () => { expect(MIN_TARGET_SIZE_AA).toBe(24); expect(MIN_TARGET_SIZE_AAA).toBe(44); });
  it("ORACLE: platform minimum equals the staff app helper", () => { for (const os of ["android", "ios", "web", "windows", ""]) expect(platformTargetMin(os)).toBe(touchMinFor(os)); });
  it("AA level passes at 24x24 and fails below", () => {
    expect(checkTargetSize({ width: 24, height: 24 }).pass).toBe(true);
    expect(checkTargetSize({ width: 23.9, height: 40 }).pass).toBe(false);
    expect(checkTargetSize({ width: 40, height: 23 }).pass).toBe(false);
  });
  it("platform level uses 48 on android and 44 elsewhere", () => {
    expect(checkTargetSize({ width: 47, height: 60 }, { level: "platform", platform: "android" }).pass).toBe(false);
    expect(checkTargetSize({ width: 48, height: 48 }, { level: "platform", platform: "android" }).pass).toBe(true);
    expect(checkTargetSize({ width: 44, height: 44 }, { level: "platform", platform: "ios" }).pass).toBe(true);
    expect(checkTargetSize({ width: 43, height: 44 }, { level: "platform", platform: "ios" }).pass).toBe(false);
  });
  it("AAA level needs 44", () => { expect(checkTargetSize({ width: 44, height: 44 }, { level: "AAA" }).pass).toBe(true); expect(checkTargetSize({ width: 30, height: 44 }, { level: "AAA" }).pass).toBe(false); });
  it("reports the required size and rejects invalid sizes", () => {
    expect(checkTargetSize({ width: 10, height: 10 })).toEqual({ pass: false, required: 24 });
    expect(checkTargetSize({ width: Number.NaN, height: 30 }).pass).toBe(false);
    expect(checkTargetSize({ width: -5, height: 30 }).pass).toBe(false);
  });
});

describe("target spacing exception (SC 2.5.8)", () => {
  const t = (id: string, x: number, y: number, width = 16, height = 16) => ({ id, x, y, width, height });
  it("an undersized target with free space around it passes", () => { expect(findTargetViolations([t("a", 0, 0)])).toEqual([]); });
  it("full-size targets never violate, even when touching", () => { expect(findTargetViolations([t("a", 0, 0, 24, 24), t("b", 24, 0, 24, 24)])).toEqual([]); });
  it("two undersized targets whose 24 px circles overlap both violate", () => {
    expect(findTargetViolations([t("a", 0, 0), t("b", 20, 0)]).map((v) => v.id).sort()).toEqual(["a", "b"]);
  });
  it("circles that only touch do not intersect", () => {
    // centres 24 apart (8+8 and 32+8): circles of radius 12 touch at one point
    expect(findTargetViolations([t("a", 0, 0), t("b", 24, 0)])).toEqual([]);
  });
  it("an undersized target whose circle reaches a neighbouring full-size target violates", () => {
    const v = findTargetViolations([t("small", 0, 0), t("big", 18, 0, 40, 40)]);
    expect(v).toEqual([{ id: "small", reason: "undersized-without-spacing" }]);
  });
  it("a neighbouring full-size target just outside the circle is fine", () => {
    // small centre x=8, circle reaches x=20; big starts at 20 (touch only)
    expect(findTargetViolations([t("small", 0, 0), t("big", 20, 0, 40, 40)])).toEqual([]);
  });
  it("a target undersized in one dimension only (narrow and tall) still needs spacing", () => {
    expect(findTargetViolations([t("a", 0, 0, 16, 40), t("b", 20, 0, 16, 40)]).map((v) => v.id)).toEqual(["a", "b"]);
    expect(findTargetViolations([t("a", 0, 0, 40, 16), t("b", 0, 20, 40, 16)]).map((v) => v.id)).toEqual(["a", "b"]);
  });
  it("output is ordered by input order", () => { expect(findTargetViolations([t("z", 0, 0), t("a", 10, 0)]).map((v) => v.id)).toEqual(["z", "a"]); });
  it("ignores targets with invalid geometry instead of throwing", () => { expect(findTargetViolations([t("a", 0, 0), { id: "bad", x: Number.NaN, y: 0, width: 1, height: 1 }])).toEqual([]); });
});
