import { WIDTH_BREAKPOINTS, HEIGHT_BREAKPOINTS, widthClass, heightClass, orientationOf, windowClass, normalizeMetrics, FALLBACK_METRICS } from "../../../packages/adaptive-layout/src";

describe("window size classes (Material 3 thresholds: width 600 and 840, height 480 and 900)", () => {
  it("constants", () => { expect(WIDTH_BREAKPOINTS).toEqual({ medium: 600, expanded: 840 }); expect(HEIGHT_BREAKPOINTS).toEqual({ medium: 480, expanded: 900 }); });
  it("width boundaries", () => {
    expect([0, 320, 599.9, 600, 839.9, 840, 1280].map(widthClass)).toEqual(["compact", "compact", "compact", "medium", "medium", "expanded", "expanded"]);
  });
  it("height boundaries", () => { expect([0, 479.9, 480, 899.9, 900].map(heightClass)).toEqual(["compact", "compact", "medium", "medium", "expanded"]); });
  it("invalid sizes mean compact (the smallest layout is always safe)", () => {
    for (const v of [Number.NaN, -1, Infinity, undefined as unknown as number]) { expect(widthClass(v)).toBe("compact"); expect(heightClass(v)).toBe("compact"); }
  });
  it("orientation: a square window is portrait", () => { expect(orientationOf({ width: 800, height: 600 })).toBe("landscape"); expect(orientationOf({ width: 600, height: 600 })).toBe("portrait"); expect(orientationOf({ width: 390, height: 844 })).toBe("portrait"); });
  it("windowClass combines both", () => { expect(windowClass({ width: 1024, height: 768 })).toEqual({ width: "expanded", height: "medium", orientation: "landscape" }); });
});

describe("normalizeMetrics", () => {
  it("keeps good numbers, falls back per field", () => {
    expect(normalizeMetrics({ width: 390, height: 844, fontScale: 1.3 })).toEqual({ width: 390, height: 844, fontScale: 1.3 });
    expect(normalizeMetrics({ width: Number.NaN, height: 100 })).toEqual({ ...FALLBACK_METRICS, height: 100 });
    expect(normalizeMetrics(null)).toEqual(FALLBACK_METRICS); expect(normalizeMetrics("x")).toEqual(FALLBACK_METRICS);
  });
  it("the fallback is a small portrait phone, compact in both directions", () => { expect(FALLBACK_METRICS).toEqual({ width: 360, height: 640, fontScale: 1 }); expect(widthClass(FALLBACK_METRICS.width)).toBe("compact"); });
  it("font scale is bounded 0.5 to 4", () => { expect(normalizeMetrics({ width: 1, height: 1, fontScale: 9 }).fontScale).toBe(4); expect(normalizeMetrics({ width: 1, height: 1, fontScale: 0 }).fontScale).toBe(0.5); });
});
