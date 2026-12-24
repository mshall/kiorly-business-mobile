import { nextFocusIndex, createFocusScopeStack } from "../../../packages/accessibility/src";

describe("nextFocusIndex", () => {
  it("moves and wraps", () => {
    expect(nextFocusIndex(0, 3, "next")).toBe(1); expect(nextFocusIndex(2, 3, "next")).toBe(0); expect(nextFocusIndex(0, 3, "prev")).toBe(2);
    expect(nextFocusIndex(1, 3, "first")).toBe(0); expect(nextFocusIndex(1, 3, "last")).toBe(2);
  });
  it("can stop at the ends", () => { expect(nextFocusIndex(2, 3, "next", { wrap: false })).toBe(2); expect(nextFocusIndex(0, 3, "prev", { wrap: false })).toBe(0); });
  it("an empty list or an invalid count has no target", () => { expect(nextFocusIndex(0, 0, "next")).toBe(-1); expect(nextFocusIndex(0, Number.NaN, "next")).toBe(-1); expect(nextFocusIndex(0, -2, "last")).toBe(-1); });
  it("an out of range or unset current starts from the edge", () => { expect(nextFocusIndex(-1, 3, "next")).toBe(0); expect(nextFocusIndex(-1, 3, "prev")).toBe(2); expect(nextFocusIndex(9, 3, "next")).toBe(0); });
});

describe("focus scope stack (modals, sheets)", () => {
  it("returns focus to the opener of the popped scope", () => {
    const s = createFocusScopeStack();
    s.push("dialog-1", "open-button"); s.push("dialog-2", "dialog-1-field");
    expect(s.active()).toBe("dialog-2"); expect(s.depth()).toBe(2);
    expect(s.pop()).toEqual({ scope: "dialog-2", restoreTo: "dialog-1-field" }); expect(s.active()).toBe("dialog-1");
    expect(s.pop()).toEqual({ scope: "dialog-1", restoreTo: "open-button" }); expect(s.active()).toBeUndefined();
    expect(s.pop()).toBeUndefined();
  });
  it("a scope without an opener restores to nothing", () => { const s = createFocusScopeStack(); s.push("sheet"); expect(s.pop()).toEqual({ scope: "sheet", restoreTo: undefined }); });
  it("pushing the active scope again is idempotent", () => { const s = createFocusScopeStack(); s.push("a", "x"); s.push("a", "y"); expect(s.depth()).toBe(1); expect(s.pop()?.restoreTo).toBe("x"); });
  it("removing a scope from the middle keeps the others (screen closed out of order)", () => {
    const s = createFocusScopeStack(); s.push("a", "1"); s.push("b", "2"); s.push("c", "3");
    expect(s.remove("b")).toEqual({ scope: "b", restoreTo: "2" }); expect(s.depth()).toBe(2); expect(s.active()).toBe("c"); expect(s.remove("zzz")).toBeUndefined();
  });
  it("is bounded", () => { const s = createFocusScopeStack({ maxDepth: 2 }); s.push("a"); s.push("b"); expect(s.push("c")).toBe(false); expect(s.depth()).toBe(2); });
});
