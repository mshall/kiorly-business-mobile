# Biz adoption recipe (not applied in 0.1.0)

Status: FIXTURE_TESTED locally, UNVERIFIED on a device. The adoption itself is a separate, later PR (one capability per PR, the Biz app is high traffic).

## What was verified (26 Dec 2026, W374)
With the two thin shims below replacing `src/offline/queue.ts` and `src/offline/readCache.ts` (nothing else changed), the whole Biz jest suite and `tsc --noEmit` pass, including the ORIGINAL, unchanged `core-offline.test.ts`, `offline-vault.test.ts` and `read-cache.test.ts`. `vault.ts` (Keychain / Keystore, AES-256-GCM) stays in the app as the vault port adapter; `mutate.ts`, `network.ts` and `SyncDriver.tsx` are untouched.

## queue.ts shim
```ts
import { prefs } from "@/lib/storage";
import type { Product } from "@/api/products";
import { createOfflineQueue, hasConflict as hc, uid as u } from "@kiorly/offline";
import type { QueuedOp as QO, Precondition as P, Transport as T, Reader as R, OpStatus as OS } from "@kiorly/offline";
import { SEALED, open, seal } from "./vault";
export type OpStatus = OS; export type Precondition = P; export type QueuedOp = QO<Product>; export type Transport = T<Product>; export type Reader = R<Product>;
const q = createOfflineQueue<Product>({
  storage: { get: (k) => prefs.get(k), set: (k, v) => prefs.set(k, v), remove: (k) => prefs.remove(k) },
  vault: { encryptsAtRest: true, isSealed: (s) => s.startsWith(SEALED), seal, open },
  defaultClass: "D",            // what every Biz queueable op is today; new call sites should pass `kind` or `opClass`
  // isEnabled: () => flags.isOn("kuxf.offline"),   // add when the flag is wired
});
export const hasConflict = hc; export const uid = u;
export const { setActiveOwners, visibleQueue, loadQueue, subscribe, getQueue, snapshot, enqueue, flush, resolve, dependentsOf, clearOwner, unsentCount } = q;
export const __resetForTests = q.resetForTests; export const __unloadForTests = q.unloadForTests;
```
`readCache.ts` is the same pattern over `createReadCache` (`write`, `read`, `clear`).

## Order of adoption PRs (each its own PR, pinned tarball, hotspot queue for `vendor/*.tgz` and `package-lock.json`)
1. Biz shims above (+ the `@kiorly/offline` dependency line). Behaviour unchanged.
2. Biz call sites move from the `queueable` flag to `kind` / `opClass`; the pharmacy stock-count call site is decided by KUXF-05b (POLICY-02), never silently.
3. Clinic web drafts (`patients.offline_drafts`) behind the draft store port; lab phlebotomy and pharmacy POS only after KUXF-05b (POLICY-01 means the POS payments array is class E).
