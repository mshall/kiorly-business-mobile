export type Direction = "ltr" | "rtl";
export const directionFor = (locale: string): Direction => (/^ar($|[-_])/i.test(locale) ? "rtl" : "ltr");

export const physicalSide = (side: "start" | "end", dir: Direction): "left" | "right" => ((side === "start") === (dir === "ltr") ? "left" : "right");
export function resolveEdges<T>(e: { start: T; end: T }, dir: Direction): { left: T; right: T } {
  return dir === "ltr" ? { left: e.start, right: e.end } : { left: e.end, right: e.start };
}
/** Left offset of an element of `width` after mirroring inside a container of `containerWidth`. Applying it twice gives the original. */
export const mirrorX = (x: number, width: number, containerWidth: number, dir: Direction): number => (dir === "rtl" ? containerWidth - x - width : x);

/**
 * What mirrors in right-to-left. Clinical left/right (laterality: left eye, right wrist), imaging, signatures and scan codes (barcode, QR) are NEVER
 * mirrored in either direction: mirroring them changes their meaning. Unknown kinds are not mirrored.
 */
export const NEVER_MIRROR = ["imaging", "laterality", "signature", "scan-code"] as const;
export const MIRRORED_IN_RTL = ["chrome", "directional-icon", "text"] as const;
export type MirrorKind = (typeof NEVER_MIRROR)[number] | (typeof MIRRORED_IN_RTL)[number];
export const shouldMirror = (kind: MirrorKind, dir: Direction): boolean => dir === "rtl" && (MIRRORED_IN_RTL as readonly string[]).includes(kind);

/** The list pane sits on the start side. */
export const paneSides = (dir: Direction): { list: "left" | "right"; detail: "left" | "right" } => ({ list: physicalSide("start", dir), detail: physicalSide("end", dir) });
