/**
 * QR segmentation (numeric, alphanumeric, byte) with the `qrcode` 1.5.x strategy, so `encodeQr(text, { compat: "qrcode" })` yields the same symbol as
 * `qrcode.create(text)` (the library every Kiorly product encoder calls). ECI and Kanji are not used (the library only uses Kanji when a Shift JIS
 * function is registered, which no Kiorly product does).
 *
 * What is reproduced on purpose, quirks included, because a payment QR must not change shape:
 *  1. the text is cut into runs of digits, of the alphanumeric symbols without digits (`A-Z`, space and `$%*+-./:`) and of everything else;
 *  2. the version is estimated from those runs, each run in its own best mode (a run of digits is numeric even when it is one digit);
 *  3. the cheapest mix is searched on a graph (each run may stay in its mode or fall back to a wider one) with the library's own edge weights,
 *     which include a statefully mutated `lastCount` (kept as is) and the character-count width of the ESTIMATED version;
 *  4. the shortest path is found with Dijkstra where ties are settled by queue insertion order, as the library's stable-sorted queue does;
 *  5. adjacent segments of one mode are merged, and the final version is the smallest one that holds the merged segments.
 */

export type SegMode = "numeric" | "alphanumeric" | "byte";
export interface Segment { readonly mode: SegMode; readonly data: string; readonly length: number }

const MODE_BIT: Record<SegMode, number> = { numeric: 1, alphanumeric: 2, byte: 4 };
const CC_BITS: Record<SegMode, readonly [number, number, number]> = { numeric: [10, 12, 14], alphanumeric: [9, 11, 13], byte: [8, 16, 16] };
export const modeIndicator = (m: SegMode): number => MODE_BIT[m];

/** Width of the character count field, by version bucket (1 to 9, 10 to 26, 27 to 40). */
export const charCountBits = (m: SegMode, version: number): number => (version < 10 ? CC_BITS[m][0] : version < 27 ? CC_BITS[m][1] : CC_BITS[m][2]);

export function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) { n += 4; i++; }
    else n += 3; // BMP, and a lone surrogate as U+FFFD (three bytes)
  }
  return n;
}

/** True when the text holds a UTF-16 surrogate that has no partner (the library throws on it; the compat mode refuses it). */
export function hasLoneSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) { const d = s.charCodeAt(i + 1); if (d >= 0xdc00 && d <= 0xdfff) i++; else return true; }
    else if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
}

const isDigit = (c: number): boolean => c >= 48 && c <= 57;
const isAlnumSymbol = (c: number): boolean =>
  (c >= 65 && c <= 90) || c === 32 || c === 36 || c === 37 || c === 42 || c === 43 || c === 45 || c === 46 || c === 47 || c === 58;
/** 0 digits, 1 alphanumeric symbols (no digits), 2 everything else. */
const classOf = (c: number): 0 | 1 | 2 => (isDigit(c) ? 0 : isAlnumSymbol(c) ? 1 : 2);
const CLASS_MODE: readonly SegMode[] = ["numeric", "alphanumeric", "byte"];

/** The three regular expression passes of the library, merged: they never overlap, so one scan gives the same runs in the same order. */
export function splitRuns(text: string): Segment[] {
  const out: Segment[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || classOf(text.charCodeAt(i)) !== classOf(text.charCodeAt(start))) {
      const data = text.slice(start, i);
      out.push({ mode: CLASS_MODE[classOf(text.charCodeAt(start))]!, data, length: data.length });
      start = i;
    }
  }
  return out;
}

export const segmentBits = (mode: SegMode, length: number): number =>
  mode === "numeric" ? 10 * Math.floor(length / 3) + (length % 3 ? (length % 3) * 3 + 1 : 0)
    : mode === "alphanumeric" ? 11 * Math.floor(length / 2) + 6 * (length % 2)
      : length * 8;

/** Length of a segment in the unit its count field uses (characters for numeric and alphanumeric, UTF-8 bytes for byte). */
export const segmentCount = (s: Segment): number => (s.mode === "byte" ? utf8Length(s.data) : s.data.length);

interface GNode { data: string; mode: SegMode; length: number }

function buildNodes(segs: readonly Segment[]): GNode[][] {
  const nodes: GNode[][] = [];
  for (const seg of segs) {
    if (seg.mode === "numeric") nodes.push([{ data: seg.data, mode: "numeric", length: seg.length }, { data: seg.data, mode: "alphanumeric", length: seg.length }, { data: seg.data, mode: "byte", length: seg.length }]);
    else if (seg.mode === "alphanumeric") nodes.push([{ data: seg.data, mode: "alphanumeric", length: seg.length }, { data: seg.data, mode: "byte", length: seg.length }]);
    else nodes.push([{ data: seg.data, mode: "byte", length: utf8Length(seg.data) }]);
  }
  return nodes;
}

interface Graph { map: Map<string, Map<string, number>>; table: Map<string, { node: GNode; lastCount: number }> }

function buildGraph(nodes: readonly GNode[][], version: number): Graph {
  const table: Graph["table"] = new Map();
  const map: Graph["map"] = new Map([["start", new Map()]]);
  let prevIds = ["start"];
  for (let i = 0; i < nodes.length; i++) {
    const group = nodes[i]!;
    const currentIds: string[] = [];
    for (let j = 0; j < group.length; j++) {
      const node = group[j]!;
      const key = `${i}${j}`;
      currentIds.push(key);
      table.set(key, { node, lastCount: 0 });
      map.set(key, new Map());
      for (const prevId of prevIds) {
        const prev = table.get(prevId);
        if (prev && prev.node.mode === node.mode) {
          map.get(prevId)!.set(key, segmentBits(node.mode, prev.lastCount + node.length) - segmentBits(node.mode, prev.lastCount));
          prev.lastCount += node.length;
        } else {
          if (prev) prev.lastCount = node.length;
          map.get(prevId)!.set(key, segmentBits(node.mode, node.length) + 4 + charCountBits(node.mode, version)); // switch cost
        }
      }
    }
    prevIds = currentIds;
  }
  for (const id of prevIds) map.get(id)!.set("end", 0);
  return { map, table };
}

/** Dijkstra exactly as the library runs it: stale queue entries are processed too, and equal costs leave the queue in insertion order. */
function shortestPath(map: Graph["map"]): string[] {
  const predecessors = new Map<string, string>();
  const costs = new Map<string, number>([["start", 0]]);
  const queue: Array<{ value: string; cost: number }> = [{ value: "start", cost: 0 }];
  const push = (value: string, cost: number): void => {
    let k = queue.length;
    while (k > 0 && queue[k - 1]!.cost > cost) k--;
    queue.splice(k, 0, { value, cost });
  };
  while (queue.length) {
    const closest = queue.shift()!;
    const u = closest.value;
    const edges = map.get(u);
    if (!edges) continue;
    for (const [v, w] of edges) {
      const through = closest.cost + w;
      const known = costs.get(v);
      if (known === undefined || known > through) { costs.set(v, through); push(v, through); predecessors.set(v, u); }
    }
  }
  if (!costs.has("end")) throw new Error("no path");
  const path: string[] = [];
  for (let u: string | undefined = "end"; u; u = predecessors.get(u)) path.push(u);
  return path.reverse();
}

/** The library's version estimate for a list of segments: `dataBitsOf(version)` is the data capacity in bits (codewords x 8). */
export function bestVersion(segs: readonly Segment[], dataBitsOf: (version: number) => number): number | undefined {
  if (segs.length === 0) return 1;
  if (segs.length === 1) {
    const s = segs[0]!;
    const count = segmentCount(s);
    for (let v = 1; v <= 40; v++) {
      const usable = dataBitsOf(v) - (charCountBits(s.mode, v) + 4);
      const cap = s.mode === "numeric" ? Math.floor((usable / 10) * 3) : s.mode === "alphanumeric" ? Math.floor((usable / 11) * 2) : Math.floor(usable / 8);
      if (count <= cap) return v;
    }
    return undefined;
  }
  for (let v = 1; v <= 40; v++) {
    let total = 0;
    for (const s of segs) total += charCountBits(s.mode, v) + 4 + segmentBits(s.mode, segmentCount(s));
    if (total <= dataBitsOf(v)) return v;
  }
  return undefined;
}

/** Cheapest mix of modes for the text at the given version (the library's `Segments.fromString`). */
export function optimalSegments(text: string, version: number): Segment[] {
  const nodes = buildNodes(splitRuns(text));
  const graph = buildGraph(nodes, version);
  const path = shortestPath(graph.map);
  const merged: GNode[] = [];
  for (let i = 1; i < path.length - 1; i++) {
    const node = { ...graph.table.get(path[i]!)!.node };
    const last = merged[merged.length - 1];
    if (last && last.mode === node.mode) last.data += node.data;
    else merged.push(node);
  }
  return merged.map((n) => ({ mode: n.mode, data: n.data, length: n.data.length }));
}

/** Segments the way `qrcode.create(text)` does: estimate the version from the raw runs, optimise for it, then take the smallest version that holds the result. */
export function segmentLikeQrcode(text: string, dataBitsOf: (version: number) => number): { segments: Segment[]; version: number | undefined } {
  const estimated = bestVersion(splitRuns(text), dataBitsOf);
  const segments = optimalSegments(text, estimated ?? 40);
  return { segments, version: bestVersion(segments, dataBitsOf) };
}
