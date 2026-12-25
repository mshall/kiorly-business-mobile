# Changelog

## 0.1.0

- Initial KUXF CAP-22 pure slice: closed 10-type catalogue and canonical units, `planConsent` minimum-necessary planner and four-locale `MACHINE_DRAFT` purpose/status strings, `normaliseSample` canonical-unit validation with forced `consumer_wellness` and `confirmedByHuman: false`, `createHealthData` (`connect`, `readSamples`, `disconnect`, `purgeIfDisabled`) over injected `HealthPort` / `ConsentStore` / `HealthCachePort` ports, 5-reason explicit `Unsupported` union, `./testing` fakes, `kuxf.health_data` key constant and default-ON helper.

## 0.2.0 (CAP-23 pure metadata entry point)

- Additive pure `describeSources`, `freshness`, `wearableSummary`, `wearableFreshnessLabel` and `WEARABLE_KINDS` / `WearableKind` / `WearableSource` types exported from main entry (exports map unchanged).
- Adds `WEARABLES_FLAG_KEY` (`kuxf.wearables`, still proposed/unregistered in contracts like `kuxf.health_data`) and `isWearablesEnabled` (default ON unless strict false); kill switch false yields `unsupported/kill_switch`.
- Adds 3 `freshness.*` strings to ar/en/fr/es `MACHINE_DRAFT` tables. Package version `0.2.0` with new `kiorly-health-data-0.2.0.tgz` vendor tarball; `0.1.0` tarball retained.
