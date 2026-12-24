/**
 * A tiny valid TrueType font (no outlines) whose cmap covers the Arabic blocks, built in code. It exists so tests exercise the font parser, the Identity-H
 * embedding and the glyph widths without any font file, and without a font licence in the repository. It draws nothing: never use it for output people read.
 */
const SEGMENTS: [number, number][] = [[0x0600, 0x06ff], [0xfb50, 0xfdff], [0xfe70, 0xfeff]];

export function createSyntheticArabicFont(): Uint8Array {
  const glyphStart: number[] = [];
  let g = 1;
  for (const [s, e] of SEGMENTS) { glyphStart.push(g); g += e - s + 1; }
  const numGlyphs = g;
  const segs = SEGMENTS.length + 1; // plus the 0xFFFF terminator
  const cmapLen = 4 + 8 + (16 + segs * 8);
  const head = new Uint8Array(54), hhea = new Uint8Array(36), hmtx = new Uint8Array(numGlyphs * 4), cmap = new Uint8Array(cmapLen);
  const dv = (b: Uint8Array) => new DataView(b.buffer);
  dv(head).setUint16(18, 1000); dv(head).setInt16(36, -100); dv(head).setInt16(38, -300); dv(head).setInt16(40, 1100); dv(head).setInt16(42, 900);
  dv(hhea).setInt16(4, 900); dv(hhea).setInt16(6, -300); dv(hhea).setUint16(34, numGlyphs);
  for (let i = 0; i < numGlyphs; i++) dv(hmtx).setUint16(i * 4, 400 + (i % 5) * 100);
  const c = dv(cmap);
  c.setUint16(0, 0); c.setUint16(2, 1); c.setUint16(4, 3); c.setUint16(6, 1); c.setUint32(8, 12);
  const sub = 12;
  c.setUint16(sub, 4); c.setUint16(sub + 2, 16 + segs * 8); c.setUint16(sub + 6, segs * 2);
  const ends = sub + 14, starts = ends + segs * 2 + 2, deltas = starts + segs * 2, ranges = deltas + segs * 2;
  SEGMENTS.forEach(([s, e], i) => { c.setUint16(ends + i * 2, e); c.setUint16(starts + i * 2, s); c.setInt16(deltas + i * 2, ((glyphStart[i]! - s) << 16) >> 16); c.setUint16(ranges + i * 2, 0); });
  c.setUint16(ends + SEGMENTS.length * 2, 0xffff); c.setUint16(starts + SEGMENTS.length * 2, 0xffff); c.setInt16(deltas + SEGMENTS.length * 2, 1); c.setUint16(ranges + SEGMENTS.length * 2, 0);
  const tables: [string, Uint8Array][] = [["head", head], ["hhea", hhea], ["hmtx", hmtx], ["cmap", cmap]];
  let off = 12 + tables.length * 16;
  const out = new Uint8Array(off + tables.reduce((n, [, t]) => n + t.length, 0));
  const o = dv(out);
  o.setUint32(0, 0x00010000); o.setUint16(4, tables.length);
  tables.forEach(([tag, t], i) => {
    for (let k = 0; k < 4; k++) out[12 + i * 16 + k] = tag.charCodeAt(k);
    o.setUint32(12 + i * 16 + 8, off); o.setUint32(12 + i * 16 + 12, t.length);
    out.set(t, off); off += t.length;
  });
  return out;
}
