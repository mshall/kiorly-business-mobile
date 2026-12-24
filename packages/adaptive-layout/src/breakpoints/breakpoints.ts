/** Window size classes after the Material 3 guidance (the same thresholds Apple size classes approximate): width 600 and 840, height 480 and 900, in dp / CSS px. */
export const WIDTH_BREAKPOINTS = { medium: 600, expanded: 840 } as const;
export const HEIGHT_BREAKPOINTS = { medium: 480, expanded: 900 } as const;

export type SizeClass = "compact" | "medium" | "expanded";
export type Orientation = "portrait" | "landscape";

const good = (n: number): boolean => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Invalid sizes are `compact`: the smallest layout is always usable. */
export function widthClass(width: number): SizeClass {
  if (!good(width)) return "compact";
  return width >= WIDTH_BREAKPOINTS.expanded ? "expanded" : width >= WIDTH_BREAKPOINTS.medium ? "medium" : "compact";
}
export function heightClass(height: number): SizeClass {
  if (!good(height)) return "compact";
  return height >= HEIGHT_BREAKPOINTS.expanded ? "expanded" : height >= HEIGHT_BREAKPOINTS.medium ? "medium" : "compact";
}
/** A square window counts as portrait. */
export const orientationOf = (size: { width: number; height: number }): Orientation => (size.width > size.height ? "landscape" : "portrait");

export function windowClass(size: { width: number; height: number }): { width: SizeClass; height: SizeClass; orientation: Orientation } {
  return { width: widthClass(size.width), height: heightClass(size.height), orientation: orientationOf(size) };
}
