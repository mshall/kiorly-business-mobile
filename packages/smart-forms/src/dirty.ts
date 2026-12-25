import { canonicalJson } from "./json";

export function dirtyFieldNames(baseline: Record<string, unknown>, current: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  const out: string[] = [];
  for (const k of [...keys].sort()) {
    const inB = Object.prototype.hasOwnProperty.call(baseline, k);
    const inC = Object.prototype.hasOwnProperty.call(current, k);
    if (!inB || !inC) {
      const bVal = inB ? canonicalJson(baseline[k]) : undefined;
      const cVal = inC ? canonicalJson(current[k]) : undefined;
      if (bVal !== cVal) out.push(k);
      continue;
    }
    if (canonicalJson(baseline[k]) !== canonicalJson(current[k])) out.push(k);
  }
  return out;
}
