import { BarcodeError } from "../errors";
import { charCountBits, hasLoneSurrogate, modeIndicator, optimalSegments, bestVersion, segmentLikeQrcode, type Segment, type SegMode } from "./segments";

export type { SegMode } from "./segments";

/**
 * One pure-TypeScript QR Code Model 2 encoder (versions 1 to 40, error correction L/M/Q/H, automatic mask choice) and one SVG renderer.
 * It replaces the duplicated server and mobile QR producers (registry duplicate D1) in new code. Output is pinned, module for module and byte for
 * byte, to the `qrcode` 1.5 library the existing copies use (test oracle): error correction M, 4-module quiet zone, black on white by default.
 * Segmentation (0.2.0): the default stays byte mode (0.1.0 output unchanged). `compat: "qrcode"` (or `segmentation: "auto"`) cuts the text into numeric,
 * alphanumeric and byte segments the way `qrcode.create(string)` does, which is what every product encoder calls: the symbol is then identical to the one
 * those encoders print today, version and mask included (see `segments.ts` and `src/__tests__/barcode/qr-parity.test.ts`).
 * Payload rule for callers: encode a link or code only, never patient data. This module never logs and never echoes the payload in errors.
 */
export type QrEcc = "L" | "M" | "Q" | "H";

export interface QrCode {
  readonly version: number;
  readonly size: number;
  readonly ecc: QrEcc;
  readonly mask: number;
  /** The segments that were encoded, in order (mode and character or byte count). */
  readonly segments: ReadonlyArray<{ readonly mode: SegMode; readonly length: number }>;
  /** modules[row][col], true = dark. */
  readonly modules: ReadonlyArray<ReadonlyArray<boolean>>;
}

const ECC_ORDINAL: Record<QrEcc, number> = { L: 0, M: 1, Q: 2, H: 3 };
const ECC_FORMAT_BITS: Record<QrEcc, number> = { L: 1, M: 0, Q: 3, H: 2 };
const ECC_CODEWORDS_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const NUM_ERROR_CORRECTION_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

const MIN_VERSION = 1;
const MAX_VERSION = 40;

function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
    }
    if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd; // lone surrogate
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

const numRawDataModules = (ver: number): number => {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
};
const numDataCodewords = (ver: number, ecc: QrEcc): number =>
  Math.floor(numRawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[ECC_ORDINAL[ecc]]![ver]! * NUM_ERROR_CORRECTION_BLOCKS[ECC_ORDINAL[ecc]]![ver]!;

const gfMul = (x: number, y: number): number => {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
};
function rsDivisor(degree: number): number[] {
  const r = new Array<number>(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) { r[j] = gfMul(r[j]!, root); if (j + 1 < degree) r[j] = r[j]! ^ r[j + 1]!; }
    root = gfMul(root, 2);
  }
  return r;
}
function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const r = new Array<number>(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ r.shift()!;
    r.push(0);
    divisor.forEach((c, i) => { r[i] = r[i]! ^ gfMul(c, factor); });
  }
  return r;
}

function addEccAndInterleave(data: readonly number[], ver: number, ecc: QrEcc): number[] {
  const nb = NUM_ERROR_CORRECTION_BLOCKS[ECC_ORDINAL[ecc]]![ver]!;
  const eccLen = ECC_CODEWORDS_PER_BLOCK[ECC_ORDINAL[ecc]]![ver]!;
  const raw = Math.floor(numRawDataModules(ver) / 8);
  const shortBlocks = nb - (raw % nb);
  const shortLen = Math.floor(raw / nb);
  const div = rsDivisor(eccLen);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < shortBlocks ? 0 : 1));
    k += dat.length;
    const e = rsRemainder(dat, div);
    if (i < shortBlocks) dat.push(0);
    blocks.push(dat.concat(e));
  }
  const out: number[] = [];
  for (let i = 0; i < blocks[0]!.length; i++) blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= shortBlocks) out.push(b[i]!); });
  return out;
}

const alignmentPositions = (ver: number): number[] => {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const r = [6];
  for (let pos = ver * 4 + 10; r.length < n; pos -= step) r.splice(1, 0, pos);
  return r;
};

const maskAt = (mask: number, row: number, col: number): boolean => {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return (((row * col) % 3) + ((row + col) % 2)) % 2 === 0;
  }
};

/** Penalty rules N1 to N4 exactly as the `qrcode` library scores them (it only counts finder-like runs fully inside the symbol). */
type N4Rule = "qrcode" | "floor" | "ceil-1";
/** Rule N4 (dark share) as three product encoders compute it: `qrcode` 1.5, the specimen label encoder (floor, as the standard words it) and the dental portal encoder (ceiling minus one). */
function penalty(m: boolean[][], size: number, n4: N4Rule = "qrcode"): number {
  let points = 0;
  for (let a = 0; a < size; a++) {
    let sameCol = 0, sameRow = 0, lastCol: boolean | null = null, lastRow: boolean | null = null, bitsCol = 0, bitsRow = 0;
    for (let b = 0; b < size; b++) {
      const vc = m[a]![b]!, vr = m[b]![a]!;
      if (vc === lastCol) sameCol++; else { if (sameCol >= 5) points += 3 + (sameCol - 5); lastCol = vc; sameCol = 1; }
      if (vr === lastRow) sameRow++; else { if (sameRow >= 5) points += 3 + (sameRow - 5); lastRow = vr; sameRow = 1; }
      bitsCol = ((bitsCol << 1) & 0x7ff) | (vc ? 1 : 0);
      if (b >= 10 && (bitsCol === 0x5d0 || bitsCol === 0x05d)) points += 40;
      bitsRow = ((bitsRow << 1) & 0x7ff) | (vr ? 1 : 0);
      if (b >= 10 && (bitsRow === 0x5d0 || bitsRow === 0x05d)) points += 40;
    }
    if (sameCol >= 5) points += 3 + (sameCol - 5);
    if (sameRow >= 5) points += 3 + (sameRow - 5);
  }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    const s = (m[r]![c]! ? 1 : 0) + (m[r]![c + 1]! ? 1 : 0) + (m[r + 1]![c]! ? 1 : 0) + (m[r + 1]![c + 1]! ? 1 : 0);
    if (s === 4 || s === 0) points += 3;
  }
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (m[r]![c]) dark++;
  const cells = size * size;
  if (n4 === "floor") return points + Math.floor(Math.abs((dark * 100) / cells - 50) / 5) * 10;
  if (n4 === "ceil-1") return points + (Math.ceil(Math.abs(dark * 20 - cells * 10) / cells) - 1) * 10;
  return points + Math.abs(Math.ceil((dark * 100) / cells / 5) - 10) * 10;
}

export interface EncodeQrOptions {
  /** Error correction level, default "M". */
  ecc?: QrEcc;
  /** Lowest version to use (1 to 40), default 1. The encoder raises it when the payload needs more room. */
  minVersion?: number;
  /**
   * `"byte"` (default, the 0.1.0 behaviour): one byte segment. `"auto"`: numeric, alphanumeric and byte segments chosen like `qrcode` 1.5 `create(string)`
   * (shortest bit stream, same version estimate, same tie breaks). Empty text is accepted and encoded as an empty byte segment.
   */
  segmentation?: "byte" | "auto";
  /**
   * `"qrcode"`: reproduce `qrcode.create(string)` exactly. Implies `segmentation: "auto"` and, like the library, refuses empty text and text with an
   * unpaired surrogate (`BarcodeError` `INVALID_PAYLOAD`; the library throws there). Use it when a product encoder is replaced and its symbols must not change.
   * `"dental"` and `"lab-specimens"`: byte mode with the mask rule of the dental portal encoder and of the lab specimen label encoder (they score the dark
   * share differently from the library and from each other, so about two symbols in a hundred take another mask). The product keeps its own size limit.
   */
  compat?: "qrcode" | "dental" | "lab-specimens";
}

const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

/** Encodes text into a QR symbol: one byte segment (default) or, with `compat: "qrcode"` / `segmentation: "auto"`, numeric, alphanumeric and byte segments like `qrcode.create(string)`. Throws BarcodeError PAYLOAD_TOO_LONG when it does not fit version 40 at the chosen level. */
export function encodeQr(text: string, opts: EncodeQrOptions = {}): QrCode {
  const ecc = opts.ecc ?? "M";
  if (!(ecc in ECC_ORDINAL)) throw new BarcodeError("INVALID_OPTION");
  const minV = opts.minVersion ?? MIN_VERSION;
  if (!Number.isInteger(minV) || minV < MIN_VERSION || minV > MAX_VERSION) throw new BarcodeError("INVALID_OPTION");
  if (opts.compat !== undefined && opts.compat !== "qrcode" && opts.compat !== "dental" && opts.compat !== "lab-specimens") throw new BarcodeError("INVALID_OPTION");
  if (opts.segmentation !== undefined && opts.segmentation !== "byte" && opts.segmentation !== "auto") throw new BarcodeError("INVALID_OPTION");
  if (opts.compat === "qrcode" && opts.segmentation === "byte") throw new BarcodeError("INVALID_OPTION");
  if ((opts.compat === "dental" || opts.compat === "lab-specimens") && opts.segmentation === "auto") throw new BarcodeError("INVALID_OPTION");
  const n4: N4Rule = opts.compat === "dental" ? "ceil-1" : opts.compat === "lab-specimens" ? "floor" : "qrcode";
  const str = String(text);
  const auto = opts.compat === "qrcode" || opts.segmentation === "auto";
  if (opts.compat === "qrcode" && (str === "" || hasLoneSurrogate(str))) throw new BarcodeError("INVALID_PAYLOAD");
  const dataBitsOf = (v: number): number => numDataCodewords(v, ecc) * 8;

  let segments: Segment[];
  let ver: number;
  if (!auto) {
    segments = [{ mode: "byte", data: str, length: str.length }];
    const nbytes = utf8Bytes(str).length;
    ver = minV;
    for (;; ver++) {
      if (ver > MAX_VERSION) throw new BarcodeError("PAYLOAD_TOO_LONG");
      if (4 + charCountBits("byte", ver) + nbytes * 8 <= dataBitsOf(ver)) break;
    }
  } else {
    let best: number | undefined;
    if (str === "") { segments = [{ mode: "byte", data: "", length: 0 }]; best = bestVersion(segments, dataBitsOf); }
    else if (minV > MIN_VERSION) { segments = optimalSegments(str, minV); best = bestVersion(segments, dataBitsOf); } // a forced version re-optimises for it, as the library does
    else ({ segments, version: best } = segmentLikeQrcode(str, dataBitsOf));
    if (best === undefined) throw new BarcodeError("PAYLOAD_TOO_LONG");
    ver = Math.max(minV, best);
  }

  const bits: number[] = [];
  const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  for (const sg of segments) {
    put(modeIndicator(sg.mode), 4);
    if (sg.mode === "byte") {
      const bytes = utf8Bytes(sg.data);
      put(bytes.length, charCountBits("byte", ver));
      for (const b of bytes) put(b, 8);
    } else if (sg.mode === "numeric") {
      put(sg.data.length, charCountBits("numeric", ver));
      for (let i = 0; i < sg.data.length; i += 3) { const g = sg.data.slice(i, i + 3); put(parseInt(g, 10), g.length * 3 + 1); }
    } else {
      put(sg.data.length, charCountBits("alphanumeric", ver));
      for (let i = 0; i < sg.data.length; i += 2) {
        if (i + 1 < sg.data.length) put(ALNUM.indexOf(sg.data[i]!) * 45 + ALNUM.indexOf(sg.data[i + 1]!), 11);
        else put(ALNUM.indexOf(sg.data[i]!), 6);
      }
    }
  }
  const cap = dataBitsOf(ver);
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = new Array(bits.length / 8).fill(0);
  bits.forEach((b, i) => { data[i >>> 3] = data[i >>> 3]! | (b << (7 - (i & 7))); });
  const codewords = addEccAndInterleave(data, ver, ecc);

  const size = ver * 4 + 17;
  const m: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fn: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const setFn = (x: number, y: number, dark: boolean) => { m[y]![x] = dark; fn[y]![x] = true; };
  for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const align = alignmentPositions(ver);
  for (let i = 0; i < align.length; i++) for (let j = 0; j < align.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(align[i]! + dx, align[j]! + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const drawFormat = (mask: number) => {
    const d = (ECC_FORMAT_BITS[ecc] << 3) | mask;
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bitsF = ((d << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((bitsF >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
    setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
    setFn(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const v = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((v >>> i) & 1) !== 0, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      setFn(a, b, dark); setFn(b, a, dark);
    }
  }
  // Codeword placement, zigzag from the bottom right.
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
      if (!fn[y]![x] && k < codewords.length * 8) { m[y]![x] = ((codewords[k >>> 3]! >>> (7 - (k & 7))) & 1) !== 0; k++; }
    }
  }
  const applyMask = (mask: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y]![x] && maskAt(mask, y, x)) m[y]![x] = !m[y]![x]; };
  let best = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    drawFormat(mask); applyMask(mask);
    const s = penalty(m, size, n4);
    if (s < bestScore) { best = mask; bestScore = s; }
    applyMask(mask);
  }
  drawFormat(best); applyMask(best);
  return { version: ver, size, ecc, mask: best, segments: segments.map((g) => ({ mode: g.mode, length: g.mode === "byte" ? utf8Bytes(g.data).length : g.data.length })), modules: m };
}

export interface QrSvgOptions {
  /** Quiet zone in modules, default 4 (the minimum the standard asks for). */
  margin?: number;
  /** Dark module colour, `#rrggbb`, default #000000. */
  color?: string;
  /** Background colour, `#rrggbb`, default #ffffff. */
  background?: string;
  /** Optional fixed pixel width and height. */
  width?: number;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Renders a symbol as an SVG made of horizontal runs (`M4 4.5h7m2 0h1`), the format the existing server QR copies and the Business `parseQrSvg` already read. */
export function qrToSvg(qr: QrCode, opts: QrSvgOptions = {}): string {
  const margin = opts.margin ?? 4, dark = (opts.color ?? "#000000").toLowerCase(), light = (opts.background ?? "#ffffff").toLowerCase();
  if (!Number.isInteger(margin) || margin < 0 || margin > 32 || !HEX.test(dark) || !HEX.test(light)) throw new BarcodeError("INVALID_OPTION");
  if (opts.width !== undefined && (!Number.isInteger(opts.width) || opts.width < 1 || opts.width > 8192)) throw new BarcodeError("INVALID_OPTION");
  const size = qr.size, total = size + margin * 2;
  let path = "", moveBy = 0, newRow = false, line = 0;
  for (let i = 0; i < size * size; i++) {
    const col = i % size, row = Math.floor(i / size), on = qr.modules[row]![col]!;
    if (!col && !newRow) newRow = true;
    if (on) {
      line++;
      if (!(i > 0 && col > 0 && qr.modules[row]![col - 1]!)) {
        path += newRow ? `M${col + margin} ${0.5 + row + margin}` : `m${moveBy} 0`;
        moveBy = 0;
        newRow = false;
      }
      if (!(col + 1 < size && qr.modules[row]![col + 1]!)) { path += `h${line}`; line = 0; }
    } else moveBy++;
  }
  const w = opts.width ? `width="${opts.width}" height="${opts.width}" ` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" ${w}viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><path fill="${light}" d="M0 0h${total}v${total}H0z"/><path stroke="${dark}" d="${path}"/></svg>\n`;
}

/** Convenience: encode and render. Default error correction M, quiet zone 4. With `compat: "qrcode"` byte-identical to the `qrcode` library's `toString(url, { type: "svg" })` that the product `qr-svg.ts` copies call. */
export function qrSvg(text: string, opts: EncodeQrOptions & QrSvgOptions = {}): string {
  return qrToSvg(encodeQr(text, { ecc: opts.ecc, minVersion: opts.minVersion, segmentation: opts.segmentation, compat: opts.compat }), opts);
}

/** `data:` URI for an SVG string, for image components that take a URI. */
export const svgToDataUri = (svg: string): string => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
