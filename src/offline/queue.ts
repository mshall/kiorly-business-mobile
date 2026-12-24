// Offline-first write queue (see Docs/OFFLINE_SYNC.md). Since the KUXF adoption (W381) the queue lives in `@kiorly/offline` (FIFO per owner, idempotency keys,
// base-revision precondition, conflict parking, typed refusal of class E); this module wires the app's ports (key-value store, Keychain/Keystore vault) and keeps
// the call shapes every screen already uses. The Biz queue storage key and the sealed format are the package defaults, so the existing encrypted queue is read as is.
import { prefs } from "@/lib/storage";
import type { Product } from "@/api/products";
import { createOfflineQueue, hasConflict as hc, uid as u } from "@kiorly/offline";
import type { OpStatus as OS, Precondition as P, QueuedOp as QO, Reader as R, Transport as T } from "@kiorly/offline";
import { SEALED, open, seal } from "./vault";
import { KUXF_OFFLINE, isKuxfOn } from "@/lib/kuxfFlags";

export type OpStatus = OS;
export type Precondition = P;
export type QueuedOp = QO<Product>;
export type Transport = T<Product>;
export type Reader = R<Product>;

const q = createOfflineQueue<Product>({
  storage: { get: (k) => prefs.get(k), set: (k, v) => prefs.set(k, v), remove: (k) => prefs.remove(k) },
  vault: { encryptsAtRest: true, isSealed: (s) => s.startsWith(SEALED), seal, open },
  defaultClass: "D", // what every Biz queueable op is today; new call sites pass `kind` or `opClass` (stock count stays here until KUXF-05b rules on POLICY-02)
  // Kill switch `kuxf.offline` (contracts 2.15.0, default ON): OFF refuses NEW queued writes only (`mutate` then reports the network error as before); ops already stored still flush and
  // clear, sign-out purge is unaffected, and no queueable call site is a revocation or withdrawal (see src/__tests__/kuxf-flags.test.ts).
  isEnabled: () => isKuxfOn(KUXF_OFFLINE),
});

export const hasConflict = hc;
export const uid = u;
export const { setActiveOwners, visibleQueue, loadQueue, subscribe, getQueue, snapshot, enqueue, flush, resolve, dependentsOf, clearOwner, unsentCount } = q;
export const __resetForTests = q.resetForTests;
export const __unloadForTests = q.unloadForTests;
