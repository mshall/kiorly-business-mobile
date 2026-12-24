import { boundedEditDistance, boundedPrefixDistance, editBudget } from "../../../packages/search/src";

/** Reference: full (unbounded) optimal string alignment distance, written independently as the plain textbook matrix. */
function reference(a: string, b: string): number {
  const A = Array.from(a), B = Array.from(b);
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) => Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (A[i - 1] === B[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[A.length]![B.length]!;
}

function prng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

describe("bounded edit distance", () => {
  test("known values", () => {
    expect(boundedEditDistance("kitten", "sitting", 5)).toBe(3);
    expect(boundedEditDistance("ab", "ba", 2)).toBe(1); // transposition
    expect(boundedEditDistance("", "abc", 5)).toBe(3);
    expect(boundedEditDistance("abc", "abc", 0)).toBe(0);
    expect(boundedEditDistance("محمد", "محمود", 2)).toBe(1);
  });
  test("returns max + 1 once the bound is exceeded", () => {
    expect(boundedEditDistance("abcdef", "uvwxyz", 2)).toBe(3);
    expect(boundedEditDistance("a", "abcdef", 2)).toBe(3);
    expect(boundedEditDistance("", "abc", 1)).toBe(2);
  });
  test("counts code points, not UTF-16 units", () => {
    expect(boundedEditDistance("a😀b", "a😁b", 2)).toBe(1);
  });
  test("agrees with the reference on 3000 random pairs for every bound 0..3", () => {
    const r = prng(375);
    const alpha = ["a", "b", "c", "د", "م", "ح"];
    const word = () => Array.from({ length: Math.floor(r() * 8) }, () => alpha[Math.floor(r() * alpha.length)]).join("");
    for (let n = 0; n < 3000; n++) {
      const a = word(), b = word(), full = reference(a, b);
      for (let max = 0; max <= 3; max++) expect(boundedEditDistance(a, b, max)).toBe(full <= max ? full : max + 1);
    }
  });
  test("is symmetric", () => {
    const r = prng(7);
    const alpha = ["x", "y", "z"];
    const word = () => Array.from({ length: Math.floor(r() * 7) }, () => alpha[Math.floor(r() * 3)]).join("");
    for (let n = 0; n < 500; n++) { const a = word(), b = word(); expect(boundedEditDistance(a, b, 3)).toBe(boundedEditDistance(b, a, 3)); }
  });
});

describe("typo budget", () => {
  test("by length", () => {
    expect([1, 2, 3, 4, 7, 8, 20].map((n) => editBudget(n))).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(editBudget(20, 1)).toBe(1);
    expect(editBudget(20, 0)).toBe(0);
  });
});

describe("prefix distance (as-you-type typos)", () => {
  test("a missing letter in the query still reaches the candidate prefix", () => {
    expect(boundedPrefixDistance("mohmed", "mohamed", 1)).toBe(1);
    expect(boundedPrefixDistance("moha", "mohamed", 1)).toBe(0);
    expect(boundedPrefixDistance("xyz", "mohamed", 1)).toBe(2);
  });
});
