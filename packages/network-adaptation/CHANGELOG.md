# Changelog: @kiorly/network-adaptation

Semver. A new capability or entry point is a minor.

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-07 / W371, CAP-05) first release

Pure TypeScript, zero runtime dependencies, no native code, no timers, no network calls, no storage. Entry points are separate files for selective imports: `.`, `classify`, `backoff`, `budgets`, `ports`, `controller`, `strings`, `flag`.

- Connection quality classes `OFFLINE`, `SLOW`, `MODERATE`, `FAST`, `UNKNOWN` (`classifyConnection`). Missing or unreadable information is `UNKNOWN`, never `FAST`: `FAST` needs a platform report whose numbers agree (web `effectiveType` 4g with downlink and rtt) or measured throughput from the app's own transfers (`ThroughputEstimator`: at least 3 samples of at least 16 KiB, expire after 5 minutes).
- Exponential backoff with jitter (`backoffDelayMs`, `applyJitter`, `createJitteredSleep`), server `Retry-After` as a clamped floor, and one retry decision (`decideRetry`): offline waits for the network without burning attempts, 4xx other than 408, 425 and 429 stop, and a request that may already have been applied is never repeated unless it is idempotent.
- Data-saver policy (`isDataSaver`, `applyDataSaver`): platform `saveData` or a metered link on AUTO, the user's `DATA_SAVER` or `FULL` choice wins. FULL never makes an unknown or slow connection faster.
- Transfer budgets (`TransferBudget`, `budgetFor`, `BASE_BUDGETS`, `STATIC_BUDGET`): chunk size, concurrency, request size, timeout, retry policy, image edge and quality for delivery and preview copies, implicit download cap, prefetch and autoplay, upload deferral (`shouldDeferUpload`). `imageTreatment("CLINICAL_ORIGINAL", ...)` is always `{ transform: false }`: the network never degrades a clinical original.
- Ports: `createNetInfoPort` (React Native NetInfo, passed in by the app, never imported), `createWebNetworkPort` (`navigator.onLine` and the Network Information API when present), `createManualPort` (tests, apps that own the signal). Only whitelisted, range-checked fields are copied (`sanitizeSignal`): network names, addresses and carriers cannot travel.
- Controller (`createNetworkAdaptation`): lazy port subscription, change-only notifications, `recordTransfer`, `refresh`, `dispose`. A broken port is `UNKNOWN`.
- Kill switch `kuxf.network_adaptation` (`isNetworkAdaptationEnabled`, default ON, only an explicit `false` disables). Disabled: class `UNKNOWN`, `STATIC_BUDGET` (the Document Capture runner defaults), port never touched.
- Telemetry shape `networkTelemetry` (enums and booleans only) and user strings in ar, en, fr and es (`NETWORK_STRINGS`, `noticeKeyFor`).
- Build: `npm run build:network-adaptation`; `npm run pack:network-adaptation` (green build, tests, pack, smoke install, sha256 into `vendor/`).
