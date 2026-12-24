export interface GridInput {
  readonly width: number;
  readonly minItemWidth: number;
  readonly gutter?: number;
  readonly margin?: number;
  readonly maxColumns?: number;
  /** OS text scale: items need more room when text is bigger (1 to 2 counts, below 1 does not squeeze). */
  readonly fontScale?: number;
}

/** Column count and item width for a card or tile grid. Invalid input is one column of width 0 (the caller then uses its stack layout). */
export function gridColumns(i: GridInput): { columns: number; itemWidth: number } {
  const gutter = i.gutter ?? 16; const margin = i.margin ?? 16; const maxColumns = Math.max(1, Math.floor(i.maxColumns ?? 12));
  const ok = [i.width, i.minItemWidth, gutter, margin].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) && i.minItemWidth > 0;
  if (!ok) return { columns: 1, itemWidth: 0 };
  const scale = Math.min(2, Math.max(1, Number.isFinite(i.fontScale ?? 1) ? (i.fontScale ?? 1) : 1));
  const usable = i.width - 2 * margin;
  if (usable <= 0) return { columns: 1, itemWidth: 0 };
  const min = i.minItemWidth * scale;
  const columns = Math.min(maxColumns, Math.max(1, Math.floor((usable + gutter) / (min + gutter))));
  return { columns, itemWidth: (usable - gutter * (columns - 1)) / columns };
}
