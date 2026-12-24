# Changelog: @kiorly/deep-links

Semver. A new capability or entry point is a minor. `API_VERSION` changes only with a major version.

## 0.1.0 (KUXF-09 / W372) first release
- `createLinkResolver`: closed route-table builder and resolver (`resolve`, `build`, `home`, `kinds`), table validation at construction, optional kill switch callback for `kuxf.deep_links`.
- Pending-route replay: `createPendingRouteStore` (memory only, in-app paths only, optional TTL), `holdForSignIn`, `replayPendingRoute`, `isInAppRoute`.
- `presets`: staff app table (merged from `src/lib/deepLink.ts`, oracle `deep-link.test.ts`) and patient app table with install referrer and claim code parsers (merged from `apps/mobile/src/lib/deepLink.ts`, oracle `deepLink.test.ts`).
- Universal link and app link association templates and a verification checklist (identifiers NEEDS_HUMAN, device behaviour UNVERIFIED).
- No app migrated, no native code, no flag value set.
