# Changelog: @kiorly/deep-links

Semver. A new capability or entry point is a minor. `API_VERSION` changes only with a major version.

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-09 / W372) first release
- `createLinkResolver`: closed route-table builder and resolver (`resolve`, `build`, `home`, `kinds`), table validation at construction, optional kill switch callback for `kuxf.deep_links`.
- Pending-route replay: `createPendingRouteStore` (memory only, in-app paths only, optional TTL), `holdForSignIn`, `replayPendingRoute`, `isInAppRoute`.
- `presets`: staff app table (merged from `src/lib/deepLink.ts`, oracle `deep-link.test.ts`) and patient app table with install referrer and claim code parsers (merged from `apps/mobile/src/lib/deepLink.ts`, oracle `deepLink.test.ts`).
- Universal link and app link association templates and a verification checklist (identifiers NEEDS_HUMAN, device behaviour UNVERIFIED).
- No app migrated, no native code, no flag value set.
