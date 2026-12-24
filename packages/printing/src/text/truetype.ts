/** Minimal TrueType reader: just what the PDF writer needs to embed an Arabic font (metrics, a BMP cmap, advances). No font file ships with this package. */
export type ArabicFont = {
  data: Uint8Array;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  bbox: [number, number, number, number];
  cmap: Map<number, number>;
  advances: number[];
};

export function parseTrueType(data: Uint8Array): ArabicFont {
  const buf = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (o: number) => buf.getUint16(o);
  const i16 = (o: number) => buf.getInt16(o);
  const u32 = (o: number) => buf.getUint32(o);
  const numTables = u16(4);
  const tables = new Map<string, number>();
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    tables.set(String.fromCharCode(data[o]!, data[o + 1]!, data[o + 2]!, data[o + 3]!), u32(o + 8));
  }
  const table = (tag: string): number => {
    const off = tables.get(tag);
    if (off == null) throw new Error(`TrueType table missing: ${tag}`);
    return off;
  };
  const head = table("head");
  const unitsPerEm = u16(head + 18);
  const bbox: [number, number, number, number] = [i16(head + 36), i16(head + 38), i16(head + 40), i16(head + 42)];
  const hhea = table("hhea");
  const ascent = i16(hhea + 4);
  const descent = i16(hhea + 6);
  const numberOfHMetrics = u16(hhea + 34);
  const hmtx = table("hmtx");
  const advances: number[] = [];
  for (let i = 0; i < numberOfHMetrics; i++) advances.push(u16(hmtx + i * 4));

  const cmapOff = table("cmap");
  const cmap = new Map<number, number>();
  const subtables = u16(cmapOff + 2);
  for (let i = 0; i < subtables; i++) {
    const platformId = u16(cmapOff + 4 + i * 8);
    const encodingId = u16(cmapOff + 6 + i * 8);
    if (platformId !== 3 || encodingId !== 1) continue;
    const sub = cmapOff + u32(cmapOff + 8 + i * 8);
    if (u16(sub) !== 4) continue;
    const segX2 = u16(sub + 6);
    const ends = sub + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const rangeOffsets = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = u16(ends + s * 2);
      const start = u16(starts + s * 2);
      const delta = i16(deltas + s * 2);
      const ro = u16(rangeOffsets + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let glyph: number;
        if (ro === 0) glyph = (c + delta) & 0xffff;
        else {
          glyph = u16(rangeOffsets + s * 2 + ro + (c - start) * 2);
          if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
        }
        if (glyph !== 0) cmap.set(c, glyph);
      }
    }
  }
  return { data, unitsPerEm, ascent, descent, bbox, cmap, advances };
}

export function glyphAdvance1000(font: ArabicFont, glyph: number): number {
  const adv = font.advances[Math.min(glyph, font.advances.length - 1)] ?? font.unitsPerEm / 2;
  return Math.round((adv * 1000) / font.unitsPerEm);
}
