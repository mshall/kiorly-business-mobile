# Changelog

## 0.1.0 (KUXF-05, W374)
- First release. Queue core extracted from the Biz `src/offline/{queue,vault,readCache}.ts`; the existing Biz queue, vault and read-cache tests run unchanged against the package (`src/__tests__/offline/biz-*.test.ts`).
- Class registry A-E with typed refusal of class E (`OfflineError`, `offline.refused.online_only`), operation registry, online-only categories.
- Ports: `KeyValueStore`, `ListableStore`, `VaultPort` (no key, no algorithm in the package).
- Additive over the Biz behaviour (one deliberate tightening: `resolve(id, "retry")` keeps the base-revision precondition, only `keepMine` drops it; the Biz UI uses retry only for failed ops): class on every queued op, class C human-review and precondition rules, `resourceKey` ordering, kill switch, class A cache with sign-out purge, class C draft store, ar/en/fr/es message keys.
- Kill switch key `kuxf.offline` (flag catalogue entry in kiorly-contracts).
