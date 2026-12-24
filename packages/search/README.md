# @kiorly/search (v0.1.0)

Smart-search helpers for Kiorly apps (KUXF CAP-13): Arabic-aware normalisation, tokenisation, ranking and a federation contract. Pure TypeScript, zero runtime dependencies, no index, no network, no storage, no clock.

## Hard rules (tests enforce the ones that can be tested)

1. **No central patient index and no cross-product data sharing.** The package only ranks what a product hands it, in memory. The federation contract has each product search its own local data with its own authorisation; the shell never links, dedupes or enriches across products.
2. **Opaque ids.** Hits carry ids minted by the product (`OpaqueHitId`); never a name, phone, MRN or national id.
3. **No PHI in telemetry or logs.** `SearchTelemetryEvent` has no field for the query, tokens, titles, ids or counts, only buckets and closed codes (a `@ts-expect-error` test proves a `query` field does not compile). A test also asserts the source has no `console`, clock, randomness, network or storage call.
4. **Synthetic fixtures only.**
5. **Kill switch** `kuxf.search` (contracts flag catalogue). Only an explicit `false` disables; missing means ON. Callers fall back to their existing search.

## Entry points

| Entry | Contents |
|---|---|
| `@kiorly/search` | everything below, plus `SEARCH_VERSION` |
| `.../normalize` | `normalizeText`, `tokenize`, `toAsciiDigits`, `digitsOnly`, `foldArabicLetters`, `stripArabicArticle` |
| `.../rank` | `rankItems`, `scoreItem`, `prepareQuery`, `boundedEditDistance`, `boundedPrefixDistance`, `editBudget`, `mergeProviderHits` |
| `.../federation` | provider, request, response, hit and telemetry types; `SEARCH_FLAG_KEY`, `isSearchEnabled`, bucket helpers |

## Normalisation

`normalizeText("أَحْمَد  مـحمّد ١٢٣ José")` gives `"احمد محمد 123 jose"`. Order: NFKC, remove Arabic marks and tatweel, fold letters (أ إ آ ٱ to ا; ى ی to ي; ة to ه; ؤ to و; ئ to ي; ک to ك; plus ۀ ۃ ے ۓ), digit scripts to ASCII, lower-case and remove accents (fr/es: é è ç ñ ü, plus ß æ œ ø ł), delete apostrophes, other punctuation separates, split where Arabic meets Latin.

- The letter map and digit rules are those of the identity engine (`@kiorly/patient-identity` `normalizeArabicName`), so search keys and identity keys agree. The engine's name-only rules (joining "عبد ال…", honorific stripping) are NOT search concerns and are not applied.
- `ء` alone is kept. `ال` stripping is opt-in (`stripArabicArticle: true`) and must be applied to both sides, which `rankItems` does for you.
- No transliteration: an Arabic query does not match a Latin name and vice versa. A product that holds both spellings passes both as fields.
- Input is cut at 256 UTF-16 units and 16 tokens (configurable) to bound cost.
- Unicode property escapes are used when the engine has them, an explicit-range fallback otherwise; a test shows they agree for ar/en/fr/es. On-device Hermes behaviour: UNVERIFIED.

## Ranking

```ts
const hits = rankItems(query, items, { now: Date.now(), limit: 20 });
// items: { id: "opaque", fields: [{ name: "name", text: "..." }, { name: "mrn", text: "..." }], signals?: { lastUsedAt, useCount } }
```

Tiers (score bands are fixed and tested not to overlap): exact 1.0, prefix 0.75 to 0.9 (shorter candidate first), typo 0.65/0.5, typo-prefix 0.55/0.42, whole-query substring 0.4. Typo budget by query-token length: 1 to 3 none, 4 to 7 one edit, 8 or more two (`maxEdits` caps it, `fuzzy: false` disables it). All query tokens must match (`mode: "any"` relaxes). Field weights are per field name (0 to 2).

- **Boosts are inputs.** `signals.lastUsedAt` and `signals.useCount` come from the product (kept on device by it). The package never reads a clock: pass `now`, or recency is ignored. Boost is multiplicative and capped (`maxBoost`, default 0.15, 0 disables) and never creates a match.
- **Deterministic ties.** Score (9 decimals), then normalised first field in code-point order (never `localeCompare`), then opaque id, then input position. Output does not depend on input order or device locale.
- `explain: true` returns, per token, the field name and match kind only (no text).

## Federation (contract, types only)

A product implements `SearchProvider` (`availability`, `search`) over its own local data and session. A shell asks each allowed product and shows sections; a failing or denied provider affects only its own section. `mergeProviderHits` builds one display list (interleave by default, because scores from different products are not comparable). There is no runtime that fans out requests in this package: timeouts and cancellation belong to the app.

## Adoption (per product, separate PRs, none done here)

1. `node packages/search/scripts/pack-vendor.mjs` (npm scripts `build:search` and `pack:search` follow in a separate tiny PR, package.json is a merge hotspot) produces `vendor/kiorly-search-0.1.0.tgz` and `.sha256`; consumers add `"@kiorly/search": "file:vendor/kiorly-search-0.1.0.tgz"` like the other vendored packages.
2. Biz `src/lib/search.ts`: keep `buildHits` (routes and ids unchanged), rank the merged hits with `rankItems` behind `kuxf.search`.
3. Clinic web `filterPickListItems` and `global-patient-search`: client-side recall improves (accents, hamza, digits); server search keeps its own matching, send `tokens` as an extra hint only if the owner wants it.
4. Pharmacy drug-name search: pass brand and generic names as fields.

## Stability

Changing a fold rule, score band or bucket boundary changes ordering or stored keys: minor release plus a CHANGELOG note. Do not persist normalised text as a durable key without owner review; use it for matching in memory or in a product-owned local index.
