# Changelog

## 0.2.0 (KUXF-OFFLINE-CASH-1, Kimi) additive minor

Additive subpath `@kiorly/offline/cash` (`./cash` export, root exports unchanged apart from `OFFLINE_VERSION`): offline recording of physically received cash (`CASH_RECEIVED`, class D) built on `createOfflineQueue` and `VaultPort` — provisional receipts with explicit change and no statutory wording, local inventory deltas with manager-only server conflict rebase, pure sync classification on the existing queue (401/network stop flush and keep pending, conflicts park, discard is final), idempotency payload-mismatch guard, tenant/cashier authorisation, vault-sealed discard tombstones, hash-chained audit port, once-only recognition ledger and drawer reconciliation. Four `offline.cash.*` message keys in ar/en/fr/es (all `MACHINE_DRAFT`). Zero runtime dependencies, no plaintext store option. Status: BUILT, FIXTURE_TESTED only; nothing deployed by the package, no device evidence.

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-05, W374)
- First release. Queue core extracted from the Biz `src/offline/{queue,vault,readCache}.ts`; the existing Biz queue, vault and read-cache tests run unchanged against the package (`src/__tests__/offline/biz-*.test.ts`).
- Class registry A-E with typed refusal of class E (`OfflineError`, `offline.refused.online_only`), operation registry, online-only categories.
- Ports: `KeyValueStore`, `ListableStore`, `VaultPort` (no key, no algorithm in the package).
- Additive over the Biz behaviour (one deliberate tightening: `resolve(id, "retry")` keeps the base-revision precondition, only `keepMine` drops it; the Biz UI uses retry only for failed ops): class on every queued op, class C human-review and precondition rules, `resourceKey` ordering, kill switch, class A cache with sign-out purge, class C draft store, ar/en/fr/es message keys.
- Kill switch key `kuxf.offline` (flag catalogue entry in kiorly-contracts).
