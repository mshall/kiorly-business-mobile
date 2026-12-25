/**
 * @kiorly/offline: offline-first core (CAP-03) for the Kiorly staff and patient apps. Pure TypeScript, zero runtime dependencies.
 * Offline safety classes A-E, encrypted write queue with idempotency keys, FIFO per owner, base-revision preconditions and conflict parking (never last-write-wins),
 * class A read cache with sign-out purge, class C drafts that are never auto-final, and a typed refusal of every class E (online-only) operation.
 * Encryption and storage are ports: this package holds no key and imports no platform module.
 */
export const OFFLINE_VERSION = "0.1.1";
/** Kill switch key in the contracts flag catalogue (default ON after validation). Off: no new offline writes or caches; stored work still replays and nothing is discarded. */
export const OFFLINE_FLAG_KEY = "kuxf.offline";

export * from "./types";
export * from "./errors";
export * from "./classes";
export * from "./messages";
export { uid } from "./ids";
export { createOfflineQueue, defaultClassifyError, hasConflict } from "./queue";
export type { OfflineQueue, OfflineQueueConfig, FlushResult, QueueSnapshot, ResolveAction } from "./queue";
export { createReadCache, cacheKey, MAX_CACHE_AGE_MS, CACHE_PREFIX } from "./read-cache";
export type { ReadCache, ReadCacheConfig } from "./read-cache";
export { createDraftStore } from "./drafts";
export type { Draft, DraftStore, DraftStoreConfig, SubmitInput } from "./drafts";
export { purgeAtSignOut } from "./sign-out";
export type { SignOutPurgeInput, SignOutPurgeResult } from "./sign-out";
