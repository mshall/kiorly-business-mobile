import { splitAtHinge, normalizeFold, UNKNOWN_FOLD, fallbackFoldPort, assignSplit } from "../../../packages/adaptive-layout/src";

const win = { width: 1000, height: 700 };
describe("splitAtHinge: content never sits under the hinge", () => {
  it("vertical hinge", () => {
    const s = splitAtHinge(win, { x: 480, y: 0, width: 40, height: 700, orientation: "vertical" })!;
    expect(s.first).toEqual({ x: 0, y: 0, width: 480, height: 700 });
    expect(s.second).toEqual({ x: 520, y: 0, width: 480, height: 700 });
  });
  it("horizontal hinge", () => {
    const s = splitAtHinge(win, { x: 0, y: 340, width: 1000, height: 20, orientation: "horizontal" })!;
    expect(s.first).toEqual({ x: 0, y: 0, width: 1000, height: 340 });
    expect(s.second).toEqual({ x: 0, y: 360, width: 1000, height: 340 });
  });
  it("a zero-width seam splits without a gap", () => {
    const s = splitAtHinge(win, { x: 500, y: 0, width: 0, height: 700, orientation: "vertical" })!;
    expect(s.first.width + s.second.width).toBe(1000);
  });
  it("the panes plus the hinge cover the window exactly", () => {
    const s = splitAtHinge(win, { x: 300, y: 0, width: 60, height: 700, orientation: "vertical" })!;
    expect(s.first.width + 60 + s.second.width).toBe(1000);
  });
  it("a hinge outside the window, with bad numbers or covering an edge gives no split", () => {
    for (const h of [
      { x: 1200, y: 0, width: 40, height: 700, orientation: "vertical" as const }, { x: Number.NaN, y: 0, width: 40, height: 700, orientation: "vertical" as const },
      { x: 480, y: 0, width: -1, height: 700, orientation: "vertical" as const }, { x: 480, y: 0, width: 40, height: -1, orientation: "vertical" as const }, { x: 0, y: 0, width: 40, height: 700, orientation: "vertical" as const },
      { x: 980, y: 0, width: 40, height: 700, orientation: "vertical" as const }, { x: 480, y: 0, width: 40, height: 700, orientation: "diagonal" as never },
    ]) expect(splitAtHinge(win, h)).toBeNull();
  });
});

describe("assignSplit follows the reading direction", () => {
  const s = splitAtHinge(win, { x: 480, y: 0, width: 40, height: 700, orientation: "vertical" })!;
  it("LTR: list left, detail right", () => { expect(assignSplit(s, "vertical", "ltr")).toEqual({ list: s.first, detail: s.second }); });
  it("RTL: list takes the right-hand pane", () => { expect(assignSplit(s, "vertical", "rtl")).toEqual({ list: s.second, detail: s.first }); });
  it("a horizontal hinge keeps the list on top in both directions", () => { expect(assignSplit(s, "horizontal", "rtl")).toEqual({ list: s.first, detail: s.second }); });
});

describe("normalizeFold and the fallback port", () => {
  it("unknown is the default and nothing is guessed", () => { expect(UNKNOWN_FOLD).toEqual({ posture: "unknown" }); expect(normalizeFold(undefined)).toEqual(UNKNOWN_FOLD); expect(normalizeFold({ posture: "weird" })).toEqual(UNKNOWN_FOLD); });
  it("keeps a valid posture and a valid hinge", () => {
    const hinge = { x: 480, y: 0, width: 40, height: 700, orientation: "vertical" as const };
    expect(normalizeFold({ posture: "half-opened", hinge })).toEqual({ posture: "half-opened", hinge });
    expect(normalizeFold({ posture: "flat", hinge: { x: "a" } })).toEqual({ posture: "flat" });
  });
  it("the fallback port reports unknown", async () => { expect(await fallbackFoldPort.read()).toEqual(UNKNOWN_FOLD); });
});
