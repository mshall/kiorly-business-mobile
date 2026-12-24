/**
 * @kiorly/sync: background sync and replay engine (CAP-04) on top of `@kiorly/offline`. Pure TypeScript, zero runtime dependencies, no platform import.
 * Drains the offline queue through a transport port: FIFO per owner, an idempotency key on every request, bounded concurrency, retry and backoff from
 * `@kiorly/network-adaptation`, and a typed conflict envelope that parks an operation for a person (never overwrites, never auto-retries).
 * Class E (online-only) operations never reach the transport. Events and status carry ids, codes and counts only.
 */
export const SYNC_VERSION = "0.1.1";

export * from "./contract";
export * from "./types";
export * from "./flag";
export * from "./messages";
export { createSyncEngine, SyncError, ONLINE_ONLY_CATEGORIES } from "./engine";
export type { SyncEngine, SyncEngineConfig, ResolveOptions, SyncErrorCode } from "./engine";
export { createBackgroundSync, DEFAULT_BACKGROUND_TASK_ID } from "./background";
export type { BackgroundTaskPort, BackgroundTaskSpec, BackgroundRunContext, BackgroundResult, BackgroundSyncState } from "./background";
