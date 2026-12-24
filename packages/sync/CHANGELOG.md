# Changelog

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-06, W379)
- First release. Replay engine over the `@kiorly/offline` queue (structural port), transport port, network port (`@kiorly/network-adaptation` shape), retry decision injected.
- Revision and idempotency contract (`contract.ts`): headers, request, response model, `classifyHttpResponse`, `parseRetryAfter`, conflict envelope `kiorly.sync.conflict/1`, `effectiveResolutions`.
- Engine: single-flight drain, bounded lane concurrency, circuit breaker, backoff scheduling, deadline and `shouldStop` for OS background budgets, op-age parking (`OP_STALE`), status, events, `attention()` and person-only `resolve`.
- Background task port and `createBackgroundSync` (fakes only; UNVERIFIED on devices).
- Kill switch key `kuxf.sync` (flag catalogue entry in kiorly-contracts). Messages ar/en/fr/es (10 keys).
- `@kiorly/sync/testing`: fake server, fault-injecting transport (including crash points), fake network, manual timer and trigger, fake background port.
