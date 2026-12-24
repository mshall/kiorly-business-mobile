/**
 * Optimal string alignment distance (insert, delete, substitute, adjacent transposition) over Unicode code points, bounded: returns `max + 1`
 * as soon as the distance is known to exceed `max`. O(max * length) work thanks to the row-minimum cut-off; no allocation beyond three rows.
 */
export function boundedEditDistance(a: string, b: string, max: number): number {
  if (max < 0) return 0;
  if (a === b) return 0;
  const A = Array.from(a);
  const B = Array.from(b);
  return boundedDistanceCodePoints(A, B, max);
}

export function boundedDistanceCodePoints(A: readonly string[], B: readonly string[], max: number): number {
  const n = A.length;
  const m = B.length;
  if (Math.abs(n - m) > max) return max + 1;
  if (n === 0) return m <= max ? m : max + 1;
  if (m === 0) return n <= max ? n : max + 1;
  let prev2: number[] = new Array(m + 1).fill(0);
  let prev: number[] = Array.from({ length: m + 1 }, (_, j) => j);
  let cur: number[] = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    let rowMin = cur[0]!;
    for (let j = 1; j <= m; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2; prev2 = prev; prev = cur; cur = t;
  }
  const d = prev[m]!;
  return d > max ? max + 1 : d;
}

/** Typo budget by query-token length (code points): 0 for 1-3, 1 for 4-7, 2 for 8 and more, never above `cap`. */
export function editBudget(length: number, cap = 2): number {
  const b = length >= 8 ? 2 : length >= 4 ? 1 : 0;
  return Math.min(b, Math.max(0, cap));
}

/** Smallest distance between `query` and any prefix of `candidate` whose length is within `max` of the query length (as-you-type typo tolerance). */
export function boundedPrefixDistance(query: string, candidate: string, max: number): number {
  const Q = Array.from(query);
  const C = Array.from(candidate);
  let best = max + 1;
  const lo = Math.max(1, Q.length - max);
  const hi = Math.min(C.length, Q.length + max);
  for (let len = lo; len <= hi; len++) {
    const d = boundedDistanceCodePoints(Q, C.slice(0, len), Math.min(max, best - 1));
    if (d < best) best = d;
    if (best === 0) break;
  }
  return best;
}
