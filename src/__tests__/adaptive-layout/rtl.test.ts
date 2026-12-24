import { directionFor, physicalSide, resolveEdges, mirrorX, shouldMirror, NEVER_MIRROR, MIRRORED_IN_RTL, paneSides } from "../../../packages/adaptive-layout/src";

describe("direction", () => { it("only Arabic is RTL", () => { expect(["ar", "en", "fr", "es", "", "ar-EG", "ar_SA", "arn", "are"].map(directionFor)).toEqual(["rtl", "ltr", "ltr", "ltr", "ltr", "rtl", "rtl", "ltr", "ltr"]); }); });

describe("logical edges", () => {
  it("start and end map to physical sides", () => {
    expect(physicalSide("start", "ltr")).toBe("left"); expect(physicalSide("end", "ltr")).toBe("right");
    expect(physicalSide("start", "rtl")).toBe("right"); expect(physicalSide("end", "rtl")).toBe("left");
  });
  it("resolveEdges swaps values in RTL", () => {
    expect(resolveEdges({ start: 16, end: 4 }, "ltr")).toEqual({ left: 16, right: 4 });
    expect(resolveEdges({ start: 16, end: 4 }, "rtl")).toEqual({ left: 4, right: 16 });
  });
  it("mirrorX moves an element to the opposite side of its container in RTL only", () => {
    expect(mirrorX(10, 40, 200, "ltr")).toBe(10); expect(mirrorX(10, 40, 200, "rtl")).toBe(150);
    expect(mirrorX(mirrorX(10, 40, 200, "rtl"), 40, 200, "rtl")).toBe(10);
  });
});

describe("what never mirrors (clinical left/right, imaging, signatures, scan codes)", () => {
  it("never-mirror kinds stay put in both directions", () => {
    expect([...NEVER_MIRROR].sort()).toEqual(["imaging", "laterality", "scan-code", "signature"]);
    for (const k of NEVER_MIRROR) { expect(shouldMirror(k, "rtl")).toBe(false); expect(shouldMirror(k, "ltr")).toBe(false); }
  });
  it("chrome, directional icons and text mirror in RTL only", () => {
    expect([...MIRRORED_IN_RTL].sort()).toEqual(["chrome", "directional-icon", "text"]);
    for (const k of MIRRORED_IN_RTL) { expect(shouldMirror(k, "rtl")).toBe(true); expect(shouldMirror(k, "ltr")).toBe(false); }
  });
  it("an unknown kind is not mirrored (the safe default for clinical semantics)", () => { expect(shouldMirror("mystery" as never, "rtl")).toBe(false); });
  it("the two lists are disjoint", () => { for (const k of NEVER_MIRROR) expect((MIRRORED_IN_RTL as readonly string[]).includes(k)).toBe(false); });
});

describe("paneSides", () => { it("list on the start side", () => { expect(paneSides("ltr")).toEqual({ list: "left", detail: "right" }); expect(paneSides("rtl")).toEqual({ list: "right", detail: "left" }); }); });
