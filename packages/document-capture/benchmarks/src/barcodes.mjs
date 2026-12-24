/**
 * Code 128 (subsets B and C, FNC1 for GS1-128) encoder and a scan-line decoder, written for the benchmark only.
 * The decoder samples horizontal scan lines of a grey raster, so "decode success" is a robustness proxy for a real scanner,
 * not a vendor decoder result.
 */
const P = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(" ");
export const CODE128_PATTERNS = P;
const START_B = 104, START_C = 105, STOP = 106, FNC1 = 102, CODE_C = 99;

/** values = symbol values after the start code (without checksum and stop). */
export function code128Encode(text, { gs1 = false } = {}) {
  const vals = [];
  let start;
  const digitsOnly = /^\d+$/.test(text) && text.length % 2 === 0;
  if (gs1 || digitsOnly) {
    start = START_C;
    if (gs1) vals.push(FNC1);
  } else start = START_B;
  if (start === START_B) {
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      if (c < 32 || c > 126) throw new Error("code128 subset B supports ASCII 32..126 only");
      vals.push(c - 32);
    }
  } else {
    // GS1-128 payload is digits (application identifiers without parentheses). Use subset C for even-length digit runs.
    if (!/^\d+$/.test(text) || text.length % 2) throw new Error("subset C needs an even number of digits");
    for (let i = 0; i < text.length; i += 2) vals.push(Number(text.slice(i, i + 2)));
  }
  let sum = start;
  vals.forEach((v, i) => { sum += v * (i + 1); });
  const check = sum % 103;
  return [start, ...vals, check, STOP];
}

/** Returns module-run array [bar, space, bar, ...] widths in modules for the full symbol including quiet-zone-free bars. */
export function code128Modules(symbolValues) {
  const widths = [];
  for (const v of symbolValues) for (const ch of CODE128_PATTERNS[v]) widths.push(Number(ch));
  return widths;
}

/** Decode symbol values from a sequence of run widths (in pixels) starting with a bar. Returns text or null. */
export function decodeRuns(runs) {
  // find start code by scanning for 6-run windows
  for (let s = 0; s + 6 <= runs.length; s++) {
    const w6 = runs.slice(s, s + 6);
    const total = w6.reduce((a, b) => a + b, 0);
    const mod = total / 11;
    if (mod < 0.8) continue;
    const startVal = matchSymbol(w6, mod);
    if (startVal < 103 || startVal > 105) continue;
    const vals = [startVal];
    let pos = s + 6;
    let ok = false;
    while (pos + 6 <= runs.length) {
      const next = runs.slice(pos, pos + 6);
      const m = next.reduce((a, b) => a + b, 0) / 11;
      const v = matchSymbol(next, m);
      if (v < 0) break;
      if (v === STOP) { ok = true; break; }
      vals.push(v);
      pos += 6;
    }
    if (!ok || vals.length < 3) continue;
    const check = vals.pop();
    let sum = vals[0];
    for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
    if (sum % 103 !== check) continue;
    return valuesToText(vals);
  }
  return null;
}
function matchSymbol(w6, mod) {
  const norm = w6.map((w) => Math.max(1, Math.min(4, Math.round(w / mod))));
  const key = norm.join("");
  // the stop symbol has 7 runs (2331112); its first six runs identify it
  if (key === "233111") return STOP;
  if (norm.reduce((a, b) => a + b, 0) !== 11) return -1;
  return CODE128_PATTERNS.indexOf(key);
}
function valuesToText(vals) {
  const start = vals[0];
  let set = start === START_C ? "C" : "B";
  let out = "";
  for (let i = 1; i < vals.length; i++) {
    const v = vals[i];
    if (v === FNC1) { out += "\u001d"; continue; }
    if (set === "C") { if (v < 100) out += String(v).padStart(2, "0"); else if (v === 100) set = "B"; }
    else if (v < 95) out += String.fromCharCode(v + 32);
    else if (v === CODE_C) set = "C";
  }
  return out;
}

/** Decode a Code 128 symbol from a grey raster (one byte per pixel) by sampling many horizontal lines, both directions. */
export function decodeCode128FromGrey(grey, width, height, box) {
  const x0 = Math.max(0, Math.floor(box.x)), x1 = Math.min(width, Math.ceil(box.x + box.w));
  const y0 = Math.max(0, Math.floor(box.y)), y1 = Math.min(height, Math.ceil(box.y + box.h));
  const results = new Set();
  const lines = 9;
  for (let k = 0; k < lines; k++) {
    const y = Math.floor(y0 + ((y1 - y0) * (k + 1)) / (lines + 1));
    const row = new Float32Array(x1 - x0);
    let lo = 255, hi = 0;
    for (let x = x0; x < x1; x++) { const v = grey[y * width + x]; row[x - x0] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 40) continue;
    const thr = (lo + hi) / 2;
    const runs = [];
    let cur = row[0] < thr, len = 0, first = cur;
    for (let i = 0; i < row.length; i++) {
      const dark = row[i] < thr;
      if (dark === cur) len++; else { runs.push(len); len = 1; cur = dark; }
    }
    runs.push(len);
    // drop the leading light quiet zone so runs start with a bar
    const r = first ? runs : runs.slice(1);
    const t = decodeRuns(r);
    if (t) results.add(t);
    const tr = decodeRuns([...r].reverse());
    if (tr) results.add(tr);
  }
  return [...results];
}

/** SVG rects for a Code 128 symbol, bars starting at (x, y) with module width mw and height h. Returns {svg, width}. */
export function code128Svg(symbolValues, x, y, mw, h) {
  const widths = code128Modules(symbolValues);
  let cx = x, svg = "";
  widths.forEach((w, i) => { if (i % 2 === 0) svg += `<rect x="${cx}" y="${y}" width="${w * mw}" height="${h}" fill="#000"/>`; cx += w * mw; });
  return { svg, width: cx - x };
}
