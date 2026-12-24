/** One provider's already-ranked hits. Providers stay separate: an id is only meaningful inside its own product. */
export interface ProviderHits<H extends { readonly id: string; readonly score?: number }> {
  readonly product: string;
  readonly hits: readonly H[];
}

export interface MergedHit<H> { readonly product: string; readonly hit: H }

export interface MergeOptions {
  /** "interleave" (default): round-robin across products ordered by product id, keeping each product's own order (scores of different products are not comparable). "score": by hit score, ties by product then id. */
  readonly strategy?: "interleave" | "score";
  /** At most this many hits from one product. */
  readonly perProductCap?: number;
  readonly limit?: number;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Combines results the products returned locally into one display list. It never links records across products and never dedupes across them
 * (the same opaque id in two products is two different things). Deterministic: independent of the order of `lists`.
 */
export function mergeProviderHits<H extends { readonly id: string; readonly score?: number }>(lists: readonly ProviderHits<H>[], options: MergeOptions = {}): MergedHit<H>[] {
  const cap = options.perProductCap ?? Number.POSITIVE_INFINITY;
  const sorted = [...lists].sort((a, b) => cmp(a.product, b.product));
  const capped = sorted.map((l) => ({ product: l.product, hits: l.hits.slice(0, Math.max(0, cap)) }));
  let out: MergedHit<H>[] = [];
  if (options.strategy === "score") {
    const rows: { m: MergedHit<H>; seq: number }[] = [];
    capped.forEach((l) => l.hits.forEach((hit) => rows.push({ m: { product: l.product, hit }, seq: rows.length })));
    rows.sort((a, b) => (b.m.hit.score ?? 0) - (a.m.hit.score ?? 0) || cmp(a.m.product, b.m.product) || cmp(a.m.hit.id, b.m.hit.id) || a.seq - b.seq);
    out = rows.map((r) => r.m);
  } else {
    const longest = capped.reduce((n, l) => Math.max(n, l.hits.length), 0);
    for (let i = 0; i < longest; i++) for (const l of capped) if (i < l.hits.length) out.push({ product: l.product, hit: l.hits[i]! });
  }
  return options.limit !== undefined ? out.slice(0, Math.max(0, options.limit)) : out;
}
