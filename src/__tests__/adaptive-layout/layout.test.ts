import { resolveLayout, paneLayout, MIN_PANE_WIDTH, LIST_PANE_MAX_WIDTH, navigationFor } from "../../../packages/adaptive-layout/src";

const L = (width: number, height: number, extra: Record<string, unknown> = {}) => resolveLayout({ window: { width, height }, ...extra });

describe("navigation pattern", () => { it("bottom bar, rail, drawer", () => { expect(["compact", "medium", "expanded"].map((c) => navigationFor(c as never))).toEqual(["bottom-bar", "rail", "drawer"]); }); });

describe("resolveLayout", () => {
  it("a phone is a single pane with a bottom bar", () => {
    const l = L(390, 844);
    expect(l).toMatchObject({ adaptive: true, mode: "single", navigation: "bottom-bar", widthClass: "compact", orientation: "portrait" });
    expect(l.listWidth).toBeUndefined(); expect(l.split).toBeUndefined();
  });
  it("a tablet in landscape is two panes with a rail or a drawer", () => {
    expect(L(700, 1000)).toMatchObject({ mode: "two-pane", navigation: "rail", listWidth: MIN_PANE_WIDTH });
    expect(L(1024, 768)).toMatchObject({ mode: "two-pane", navigation: "drawer" });
  });
  it("the list pane is at least 280 and at most 400, the detail pane keeps the rest", () => {
    for (const w of [600, 700, 840, 1000, 1280, 1920]) { const l = L(w, 800); expect(l.listWidth!).toBeGreaterThanOrEqual(MIN_PANE_WIDTH); expect(l.listWidth!).toBeLessThanOrEqual(LIST_PANE_MAX_WIDTH); expect(w - l.listWidth!).toBeGreaterThanOrEqual(MIN_PANE_WIDTH); }
    expect(L(1920, 1080).listWidth).toBe(LIST_PANE_MAX_WIDTH);
  });
  it("medium windows give the list 40 percent, expanded ones 33 percent", () => { expect(L(800, 900).listWidth).toBe(320); expect(L(1200, 800).listWidth).toBe(396); });
  it("large text collapses medium windows to one pane, expanded windows stay two-pane", () => {
    expect(L(700, 1000, { fontScale: 1.6 }).mode).toBe("single");
    expect(L(700, 1000, { fontScale: 1.3 }).mode).toBe("two-pane");
    expect(L(1024, 768, { fontScale: 2 }).mode).toBe("two-pane");
  });
  it("a landscape phone (compact height, medium width) keeps the list readable: two panes only when the detail pane stays above the minimum", () => {
    expect(L(640, 360)).toMatchObject({ widthClass: "medium", heightClass: "compact", mode: "two-pane", navigation: "rail" });
    expect(L(600, 300).listWidth! + MIN_PANE_WIDTH).toBeLessThanOrEqual(600);
  });
  it("invalid window metrics give the phone layout", () => { expect(resolveLayout({ window: { width: Number.NaN, height: Number.NaN } })).toMatchObject({ mode: "single", navigation: "bottom-bar" }); expect(resolveLayout({} as never)).toMatchObject({ mode: "single" }); });
  it("is deterministic and does not read the clock or the environment", () => { expect(L(1024, 768)).toEqual(L(1024, 768)); });
});

describe("foldables", () => {
  const hinge = { x: 480, y: 0, width: 40, height: 700, orientation: "vertical" as const };
  it("half-opened or flat with a hinge: two panes either side of it, content never under the hinge", () => {
    for (const posture of ["half-opened", "flat"] as const) {
      const l = L(1000, 700, { fold: { posture, hinge } });
      expect(l.mode).toBe("two-pane"); expect(l.split).toEqual({ list: { x: 0, y: 0, width: 480, height: 700 }, detail: { x: 520, y: 0, width: 480, height: 700 } });
    }
  });
  it("in RTL the list takes the right-hand pane", () => {
    const l = L(1000, 700, { dir: "rtl", fold: { posture: "flat", hinge } });
    expect(l.split!.list.x).toBe(520); expect(l.split!.detail.x).toBe(0);
  });
  it("a hinge that would leave a pane under the minimum width is ignored", () => {
    const l = L(500, 700, { fold: { posture: "half-opened", hinge: { x: 230, y: 0, width: 40, height: 700, orientation: "vertical" } } });
    expect(l.split).toBeUndefined(); expect(l.mode).toBe("single");
  });
  it("folded or unknown posture never splits", () => {
    expect(L(1000, 700, { fold: { posture: "folded", hinge } }).split).toBeUndefined();
    expect(L(1000, 700, { fold: { posture: "unknown", hinge } }).split).toBeUndefined();
    expect(L(1000, 700).split).toBeUndefined();
  });
  it("a horizontal hinge puts the list on top", () => {
    const l = L(800, 1000, { fold: { posture: "half-opened", hinge: { x: 0, y: 490, width: 800, height: 20, orientation: "horizontal" } } });
    expect(l.split).toEqual({ list: { x: 0, y: 0, width: 800, height: 490 }, detail: { x: 0, y: 510, width: 800, height: 490 } });
  });
});

describe("kill switch off: the existing phone layout everywhere", () => {
  it("enabled false returns a single pane and a bottom bar on any window, with no split", () => {
    const hinge = { x: 480, y: 0, width: 40, height: 700, orientation: "vertical" as const };
    const l = L(1280, 800, { enabled: false, fold: { posture: "flat", hinge } });
    expect(l).toMatchObject({ adaptive: false, mode: "single", navigation: "bottom-bar" }); expect(l.split).toBeUndefined(); expect(l.listWidth).toBeUndefined();
  });
  it("paneLayout is the same function without the flag", () => { expect(paneLayout({ window: { width: 1024, height: 768 } })).toEqual(resolveLayout({ window: { width: 1024, height: 768 } })); });
});
