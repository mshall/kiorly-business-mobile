# Changelog: @kiorly/search

Semver. A new capability or entry point is a minor; changing a score band, a fold rule or a bucket boundary is a minor with a note here, because it changes ordering or keys that adopters may have stored (see README, "Stability").

## 0.1.0 (KUXF-14 / W375, CAP-13) first release

- `normalize` entry: `normalizeText`, `tokenize` (NFKC; Arabic marks and tatweel removed; alef/hamza, ya/alef maqsura/Persian ya, ta marbuta, waw-hamza, Persian kaf folded with the identity engine's map plus four extra Persian/Urdu variants; Arabic-Indic, Persian and fullwidth digits to ASCII; Latin lower-cased with accents removed for fr/es; apostrophes deleted; everything else separates; Arabic/Latin boundaries split; opt-in definite-article stripping; input and token bounds), `toAsciiDigits`, `digitsOnly`, `foldArabicLetters`.
- `rank` entry: `boundedEditDistance` (optimal string alignment over code points, early cut-off), `boundedPrefixDistance`, `editBudget`, `rankItems`, `scoreItem`, `prepareQuery` (exact, prefix, typo, typo-prefix and substring tiers with fixed score bands; field weights; caller-supplied recency and frequency signals with a bounded multiplicative boost and no hidden clock; deterministic ordering: score, normalised title in code-point order, opaque id, input position), `mergeProviderHits` (interleave or score, never links or dedupes across products).
- `federation` entry: contract types for per-product local search providers (opaque ids, closed error codes, availability, targets by route key), the telemetry event shape with no field for query text, ids or titles plus bucket helpers, and the kill switch key `kuxf.search` with `isSearchEnabled` (only an explicit `false` disables).
- Pure TypeScript, zero runtime and peer dependencies, no index, no network, no storage, no clock, no randomness.
- Oracle tests: the identity-engine Arabic fold and digits (`@kiorly/patient-identity` 0.6.0), the Clinic pick-list contains filter (recall superset), and the Biz `buildHits` payloads.

Not included (by design): any persisted index, a central or cross-product index, transliteration between Arabic and Latin, phonetic matching, a federation runtime with timeouts (types only), UI.
