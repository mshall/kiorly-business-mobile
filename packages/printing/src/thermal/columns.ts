// Thermal receipt width helper (i18n fr/es, W1-ENG-1): column counts for 80 mm and 58 mm paper and an accent-safe measure of how many printer columns a string takes.
// The printer draws one cell per base character, so a precomposed é and a decomposed e + U+0301 both take ONE column (string length would say two for the second),
// a combining mark, a zero-width joiner and a bidi control take none, and a wide (East Asian) character takes two. Text is measured after NFC normalisation.
// Pure and deterministic. Amounts are passed through untouched: this module only measures, pads and wraps, it never reformats a number.
// French and Spanish run about 35% longer than English: use expansionBudget() to size a column for the longest translation before the text exists.

// Consolidated from workspace platform/engines/thermal-width.ts (logic unchanged). Column counts at 203 dpi; see PAPER_PROFILES for the paper table.
export type ThermalPaper = "80mm" | "58mm";
export type ThermalFont = "A" | "B";
/** Printable columns at 203 dpi: 80 mm paper has 576 dots and 58 mm has 384; Font A cells are 12 dots wide, Font B (the condensed face) 9 dots. */
export const THERMAL_COLUMNS: Readonly<Record<ThermalPaper, Readonly<Record<ThermalFont, number>>>> = { "80mm": { A: 48, B: 64 }, "58mm": { A: 32, B: 42 } };
export function thermalColumns(paper: ThermalPaper, font: ThermalFont = "A"): number {
  const c = THERMAL_COLUMNS[paper]?.[font]; if (!c) throw new RangeError(`unknown thermal paper or font: ${String(paper)} ${String(font)}`); return c;
}

const ZERO = /^[\p{Mn}\p{Me}\p{Cf}\p{Cc}]$/u;
const wide = (cp: number) => (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe6f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6);
/** Printer columns taken by `text` (one line; a line break counts for nothing). */
export function columnsOf(text: string): number {
  let n = 0; for (const ch of text.normalize("NFC")) { if (ZERO.test(ch)) continue; n += wide(ch.codePointAt(0)!) ? 2 : 1; } return n;
}
export const fitsColumns = (text: string, columns: number) => columnsOf(text) <= columns;

/** Split into units that must stay together: a base character with the zero-width marks that follow it. */
function clusters(text: string): string[] {
  const out: string[] = []; for (const ch of text.normalize("NFC")) { if (out.length && ZERO.test(ch)) out[out.length - 1] += ch; else out.push(ch); } return out;
}
/** Word-wrap to `columns`. Breaks only at plain spaces: U+00A0 and U+202F (the French thousands separator and the space before : ; ! ? » ) stay inside their word, so "12 345,00" and "Total :" never split. A word longer than a line is cut between characters, never between a letter and its accent. Blank lines are kept; trailing spaces are removed. */
export function wrapColumns(text: string, columns: number): string[] {
  if (!Number.isInteger(columns) || columns < 1) throw new RangeError("columns must be a positive integer");
  const out: string[] = [];
  for (const hard of text.split("\n")) {
    let cur = ""; let curW = 0;
    for (const word of hard.split(/ +/).filter((w) => w.length)) {
      const w = columnsOf(word);
      if (cur && curW + 1 + w <= columns) { cur += ` ${word}`; curW += 1 + w; continue; }
      if (cur) { out.push(cur); cur = ""; curW = 0; }
      if (w <= columns) { cur = word; curW = w; continue; }
      let piece = ""; let pw = 0;
      for (const c of clusters(word)) { const cw = columnsOf(c); if (pw + cw > columns && piece) { out.push(piece); piece = ""; pw = 0; } piece += c; pw += cw; }
      cur = piece; curW = pw;
    }
    out.push(cur);
  }
  return out;
}
export const padEndColumns = (text: string, columns: number) => text + " ".repeat(Math.max(0, columns - columnsOf(text)));
export const padStartColumns = (text: string, columns: number) => " ".repeat(Math.max(0, columns - columnsOf(text))) + text;
export const centerColumns = (text: string, columns: number) => { const gap = Math.max(0, columns - columnsOf(text)); return " ".repeat(Math.floor(gap / 2)) + text; };

/** A label on the left and an amount (or any value) flush right. The label wraps in the space left of the value; the value sits on the last label line. When the value is so long that the label would get fewer than 4 columns, the value takes its own right-aligned line. Nothing is ever truncated. For right-to-left receipts pass `direction: "rtl"` to put the label on the right and the value on the left (strings are logical order; shape and reorder them with toVisual first when printing Arabic as glyphs). */
export function twoColumnLines(label: string, value: string, columns: number, opts: { gap?: number; direction?: "ltr" | "rtl" } = {}): string[] {
  const gap = opts.gap ?? 1; const vw = columnsOf(value); const room = columns - vw - gap; const rtl = opts.direction === "rtl";
  const join = (l: string, v: string, w: number) => (rtl ? v + " ".repeat(Math.max(gap, columns - w - columnsOf(v))) + l : l + " ".repeat(Math.max(gap, columns - w - columnsOf(v))) + v);
  if (room < 4) { const lines = wrapColumns(label, columns); lines.push(rtl ? padEndColumns(value, columns) : padStartColumns(value, columns)); return lines; }
  const lines = wrapColumns(label, room); const last = lines.pop() ?? ""; lines.push(join(last, value, columnsOf(last)));
  return lines;
}
/** Columns to reserve for a label whose English text takes `sourceColumns` (French and Spanish run about 35% longer; default factor 1.35), rounded up and capped at `max`. */
export const expansionBudget = (sourceColumns: number, max: number, factor = 1.35) => Math.min(max, Math.ceil(sourceColumns * factor));
