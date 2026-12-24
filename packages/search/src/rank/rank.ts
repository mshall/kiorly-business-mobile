import { normalizeText, tokenize, type TokenizeOptions } from "../normalize/fold";
import { boundedEditDistance, boundedPrefixDistance, editBudget } from "./distance";

/** How one query token matched. Closed set: telemetry may carry these, never text. */
export type MatchKind = "EXACT" | "PREFIX" | "FUZZY" | "FUZZY_PREFIX" | "SUBSTRING";

/** Base scores (before field weight and boosts). Fixed so ordering is explainable and testable. */
export const MATCH_SCORES = Object.freeze({ EXACT: 1, PREFIX_BASE: 0.75, PREFIX_SPAN: 0.15, FUZZY_D1: 0.65, FUZZY_D2: 0.5, FUZZY_PREFIX_D1: 0.55, FUZZY_PREFIX_D2: 0.42, SUBSTRING: 0.4 });

export interface SearchField {
  /** Closed name chosen by the caller (for example "name", "mrn", "phone"). Used for weights and explanations. */
  readonly name: string;
  readonly text: string;
}

/** Caller-supplied behaviour signals for one item. The package never reads a clock or storage: `now` and these values are inputs. */
export interface UsageSignals {
  /** Epoch milliseconds of the last time the person opened this item (kept by the product, on device). */
  readonly lastUsedAt?: number;
  /** How many times the person opened this item. */
  readonly useCount?: number;
}

export interface RankableItem<Id extends string = string> {
  /** Opaque id owned by the product. Never derived from, or equal to, a name, phone or national id. */
  readonly id: Id;
  /** First field is the display/sort key; weights below apply per field name. */
  readonly fields: readonly SearchField[];
  readonly signals?: UsageSignals;
}

export interface RankOptions extends TokenizeOptions {
  /** Field weights by name (default 1). Weights are clamped to [0, 2]. */
  readonly fieldWeights?: Readonly<Record<string, number>>;
  /** Typo tolerance on by default; `false` disables fuzzy matching entirely. */
  readonly fuzzy?: boolean;
  /** Highest edit distance allowed (0-2). Default 2; the budget still grows with token length. */
  readonly maxEdits?: number;
  /** "all" (default): every query token must match. "any": at least one. */
  readonly mode?: "all" | "any";
  /** Total boost allowed from signals as a fraction of the text score. Default 0.15, 0 disables. */
  readonly maxBoost?: number;
  /** Required for recency: the caller's current epoch milliseconds. Without it recency is ignored (no hidden clock). */
  readonly now?: number;
  /** Recency half-life in ms. Default 7 days. */
  readonly recencyHalfLifeMs?: number;
  /** Use count at which the frequency boost saturates. Default 20. */
  readonly frequencySaturation?: number;
  /** Return at most this many results (after ordering). Default: all. */
  readonly limit?: number;
  /** Include per-token explanations (kind and field name only, no text). */
  readonly explain?: boolean;
}

export interface TokenMatch { readonly queryIndex: number; readonly field: string; readonly kind: MatchKind; readonly score: number }

export interface RankedHit<I extends RankableItem = RankableItem> {
  readonly item: I;
  /** Final score (text score times boost), rounded to 9 decimals for stable comparison. */
  readonly score: number;
  /** Text score before boosts. */
  readonly textScore: number;
  readonly matches?: readonly TokenMatch[];
}

const DAY_MS = 86_400_000;
const clampWeight = (w: number | undefined) => (w === undefined || !Number.isFinite(w) ? 1 : Math.min(2, Math.max(0, w)));
const round9 = (n: number) => Math.round(n * 1e9) / 1e9;

interface PreparedField { readonly name: string; readonly weight: number; readonly tokens: readonly string[]; readonly text: string }

function prepareFields(fields: readonly SearchField[], o: RankOptions): PreparedField[] {
  return fields.map((f) => ({ name: f.name, weight: clampWeight(o.fieldWeights?.[f.name]), tokens: tokenize(f.text, o), text: normalizeText(f.text, o) }));
}

function scoreToken(q: string, f: PreparedField, fuzzy: boolean, maxEdits: number): { kind: MatchKind; score: number } | null {
  let best: { kind: MatchKind; score: number } | null = null;
  const take = (kind: MatchKind, score: number) => { if (!best || score > best.score) best = { kind, score }; };
  const qLen = Array.from(q).length;
  const budget = fuzzy ? editBudget(qLen, maxEdits) : 0;
  for (const t of f.tokens) {
    if (t === q) { take("EXACT", MATCH_SCORES.EXACT); break; }
    if (t.startsWith(q)) { take("PREFIX", MATCH_SCORES.PREFIX_BASE + MATCH_SCORES.PREFIX_SPAN * (qLen / Array.from(t).length)); continue; }
    if (budget > 0) {
      const d = boundedEditDistance(q, t, budget);
      if (d <= budget) { take("FUZZY", d === 1 ? MATCH_SCORES.FUZZY_D1 : MATCH_SCORES.FUZZY_D2); continue; }
      const pd = boundedPrefixDistance(q, t, budget);
      if (pd <= budget) take("FUZZY_PREFIX", pd === 1 ? MATCH_SCORES.FUZZY_PREFIX_D1 : MATCH_SCORES.FUZZY_PREFIX_D2);
    }
  }
  return best;
}

function boostFor(s: UsageSignals | undefined, o: RankOptions): number {
  const maxBoost = o.maxBoost ?? 0.15;
  if (!s || maxBoost <= 0) return 0;
  let recency = 0;
  if (o.now !== undefined && s.lastUsedAt !== undefined && Number.isFinite(s.lastUsedAt)) {
    const age = Math.max(0, o.now - s.lastUsedAt);
    recency = Math.pow(0.5, age / (o.recencyHalfLifeMs ?? 7 * DAY_MS));
  }
  let frequency = 0;
  if (s.useCount !== undefined && Number.isFinite(s.useCount) && s.useCount > 0) {
    const sat = Math.max(1, o.frequencySaturation ?? 20);
    frequency = Math.min(1, Math.log1p(s.useCount) / Math.log1p(sat));
  }
  return maxBoost * (0.6 * recency + 0.4 * frequency);
}

/** A parsed query, reusable across many candidates. */
export interface PreparedQuery { readonly tokens: readonly string[]; readonly text: string }

export function prepareQuery(query: string, options: TokenizeOptions = {}): PreparedQuery {
  return { tokens: tokenize(query, options), text: normalizeText(query, options) };
}

/** Text score of one item for a prepared query: null when it does not match. Pure. */
export function scoreItem(q: PreparedQuery, item: RankableItem, options: RankOptions = {}): { score: number; matches: TokenMatch[] } | null {
  if (q.tokens.length === 0) return null;
  const fuzzy = options.fuzzy !== false;
  const maxEdits = options.maxEdits ?? 2;
  const fields = prepareFields(item.fields, options);
  const matches: TokenMatch[] = [];
  let sum = 0;
  let matched = 0;
  q.tokens.forEach((tok, qi) => {
    let best: TokenMatch | null = null;
    for (const f of fields) {
      const r = scoreToken(tok, f, fuzzy, maxEdits);
      if (!r) continue;
      const s = r.score * f.weight;
      if (!best || s > best.score) best = { queryIndex: qi, field: f.name, kind: r.kind, score: s };
    }
    if (best) { matches.push(best); sum += best.score; matched++; }
  });
  const mode = options.mode ?? "all";
  if (matched === q.tokens.length || (mode === "any" && matched > 0)) return { score: sum / q.tokens.length, matches };
  // Whole-query substring inside one field ("li ha" inside "ali hassan"): the weakest tier, and a superset of a plain contains filter.
  let best = 0; let bestField = "";
  for (const f of fields) if (q.text && f.text.includes(q.text) && MATCH_SCORES.SUBSTRING * f.weight > best) { best = MATCH_SCORES.SUBSTRING * f.weight; bestField = f.name; }
  if (best > 0) return { score: best, matches: [{ queryIndex: 0, field: bestField, kind: "SUBSTRING", score: best }] };
  return null;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Ranks the given items for a query. Only what the caller passes is searched. Order: final score (descending, 9 decimals), then the normalised
 * first field (code-point order, no locale), then the opaque id, then the input position, so the result never depends on input order or locale.
 */
export function rankItems<I extends RankableItem>(query: string, items: readonly I[], options: RankOptions = {}): RankedHit<I>[] {
  const q = prepareQuery(query, options);
  if (q.tokens.length === 0) return [];
  const out: { hit: RankedHit<I>; key: string; index: number }[] = [];
  items.forEach((item, index) => {
    const r = scoreItem(q, item, options);
    if (!r) return;
    const score = round9(r.score * (1 + boostFor(item.signals, options)));
    const key = normalizeText(item.fields[0]?.text ?? "", options);
    out.push({ hit: { item, score, textScore: round9(r.score), ...(options.explain ? { matches: r.matches } : {}) }, key, index });
  });
  out.sort((a, b) => b.hit.score - a.hit.score || cmp(a.key, b.key) || cmp(a.hit.item.id, b.hit.item.id) || a.index - b.index);
  const sorted = out.map((x) => x.hit);
  return options.limit !== undefined ? sorted.slice(0, Math.max(0, options.limit)) : sorted;
}
