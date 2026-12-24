import { gridColumns } from "../../../packages/adaptive-layout/src";

describe("gridColumns", () => {
  it("fits as many columns as the minimum item width allows", () => {
    // usable = 390 - 32 = 358; (358 + 16) / (160 + 16) = 2.125 -> 2
    expect(gridColumns({ width: 390, minItemWidth: 160 }).columns).toBe(2);
    expect(gridColumns({ width: 1024, minItemWidth: 160 }).columns).toBe(5);
  });
  it("item width fills the row exactly", () => {
    const g = gridColumns({ width: 390, minItemWidth: 160 });
    expect(g.itemWidth * g.columns + 16 * (g.columns - 1) + 32).toBeCloseTo(390, 5);
  });
  it("never fewer than one column and never more than the maximum", () => {
    expect(gridColumns({ width: 100, minItemWidth: 300 }).columns).toBe(1);
    expect(gridColumns({ width: 4000, minItemWidth: 100, maxColumns: 6 }).columns).toBe(6);
  });
  it("bigger text needs wider items: fewer columns at 200%", () => {
    expect(gridColumns({ width: 1024, minItemWidth: 160, fontScale: 1 }).columns).toBeGreaterThan(gridColumns({ width: 1024, minItemWidth: 160, fontScale: 2 }).columns);
    expect(gridColumns({ width: 1024, minItemWidth: 160, fontScale: 2 }).columns).toBe(3);
  });
  it("font scale counts up to 2 only", () => { expect(gridColumns({ width: 1024, minItemWidth: 160, fontScale: 3 })).toEqual(gridColumns({ width: 1024, minItemWidth: 160, fontScale: 2 })); });
  it("font scale below 1 does not squeeze items below the minimum", () => { expect(gridColumns({ width: 390, minItemWidth: 160, fontScale: 0.5 }).columns).toBe(2); });
  it("one column at the reflow width of 320 for any sensible item", () => { expect(gridColumns({ width: 320, minItemWidth: 200 }).columns).toBe(1); });
  it("invalid input gives one column", () => {
    for (const bad of [{ width: Number.NaN, minItemWidth: 100 }, { width: 300, minItemWidth: 0 }, { width: 300, minItemWidth: Number.NaN }, { width: -5, minItemWidth: 10 }]) expect(gridColumns(bad)).toEqual({ columns: 1, itemWidth: 0 });
  });
  it("margins larger than the window leave one column of zero width, not negative", () => { expect(gridColumns({ width: 20, minItemWidth: 10, margin: 50 })).toEqual({ columns: 1, itemWidth: 0 }); });
});
