/** Ports and public types of @kiorly/sync. Everything the engine needs from the outside is a port declared here; nothing is imported from another package. */
import type { ConflictEnvelope, Resolution, SyncRequest, SyncResponse } from "./contract";

export type Unsubscribe = () => void;
export type SyncLocale = "ar" | "en" | "fr" | "es";

/* ---- the queue (structural subset of `@kiorly/offline` createOfflineQueue; the real queue satisfies it, see the fitness tests) ------------- */

export interface SyncOpView {
  readonly id: string;
  readonly product: string;
  readonly owner: string;
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  readonly idempotencyKey: string;
  readonly label?: string;
  readonly createdAt: string;
  readonly attempts: number;
  readonly status: "pending" | "failed" | "conflict";
  readonly error?: string;
  readonly serverState?: unknown;
  readonly precondition?: { readonly path: string; readonly field?: string; readonly base: string | null };
  readonly clinical?: boolean;
  readonly opClass?: string;
  readonly kind?: string;
  readonly category?: string;
}
export interface SyncFlushResult { readonly sent: number; readonly conflicts: number; readonly failed: number; readonly offline: boolean; readonly refused: number }
export interface SyncQueuePort {
  loadQueue(): Promise<readonly SyncOpView[]>;
  getQueue(): readonly SyncOpView[];
  flush(opts: { owner: string; send: (op: SyncOpView) => Promise<unknown>; read?: (product: string, path: string) => Promise<Record<string, unknown>> }): Promise<SyncFlushResult>;
  resolve(id: string, action: Resolution, o?: { confirmClinical?: boolean }): Promise<boolean>;
  /** Called on every queue change. Optional: without it the engine drains on its other triggers only. */
  subscribe?(listener: () => void): Unsubscribe;
}
export interface SyncLane { readonly id: string; readonly queue: SyncQueuePort }

/* ---- transport --------------------------------------------------------------------------------------------------------------------- */

/**
 * The app's HTTP layer. `send` resolves with a SyncResponse for every server answer (use `classifyHttpResponse`) and may throw only for
 * a failure before an answer (no connection). It must put `buildSyncHeaders(req)` on the request. It must not log the request.
 */
export interface SyncTransport {
  send(req: SyncRequest): Promise<SyncResponse>;
  /** GET of the current server copy for the base-revision check done before the write. */
  read?(product: string, path: string): Promise<Record<string, unknown>>;
}

/* ---- network (structural subset of `@kiorly/network-adaptation` createNetworkAdaptation) ------------------------------------------------ */

export interface BackoffPolicyLike { readonly baseMs: number; readonly maxMs: number; readonly factor: number; readonly jitter: "FULL" | "EQUAL" | "NONE"; readonly maxAttempts: number }
export interface NetworkSnapshotLike {
  readonly connection: string;
  readonly budget: { readonly transfersAllowed: boolean; readonly maxConcurrentTransfers: number; readonly retry: BackoffPolicyLike };
}
export interface NetworkConditionPort {
  snapshot(): NetworkSnapshotLike;
  subscribe(listener: (s: NetworkSnapshotLike) => void): Unsubscribe;
}
export interface RetryInputLike {
  attempt: number; connection: string; idempotent: boolean; policy?: BackoffPolicyLike; random?: () => number;
  failure: { retryable?: boolean; httpStatus?: number; retryAfterMs?: number | null; sent?: boolean };
}
export type RetryDecisionLike = { action: "RETRY"; delayMs: number } | { action: "WAIT_FOR_NETWORK" } | { action: "GIVE_UP"; reason: string };
/** `decideRetry` of `@kiorly/network-adaptation`, passed in by the app (this package imports nothing). Declared as a method so its narrower connection union is accepted. */
export type DecideRetry = { bivarianceHack(input: RetryInputLike): RetryDecisionLike }["bivarianceHack"];

export interface TimerPort {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
/** Optional extra triggers (app foreground, push wake-up). Each call of the listener asks for a drain. */
export interface TriggerPort { subscribe(listener: () => void): Unsubscribe }

/* ---- status and events ------------------------------------------------------------------------------------------------------------- */

export type SyncState = "idle" | "draining" | "waiting_for_network" | "backing_off" | "needs_sign_in" | "disabled" | "error";
export interface SyncStatus {
  readonly state: SyncState;
  readonly pending: number;
  readonly failed: number;
  readonly conflicts: number;
  readonly lastDrainAt: string | null;
  readonly nextAttemptAt: string | null;
}
export type StopReason = "offline" | "auth" | "circuit" | "deadline" | "disabled" | "stopped";
export type DrainReason = "manual" | "network" | "foreground" | "enqueue" | "backoff" | "background" | "resolved" | "rerun";

/**
 * Progress events for a UI and for safe counters. They carry ids, kinds, classes, codes and numbers only: never a path, a body, a label,
 * a server copy or a person's identifier.
 */
export type SyncEvent =
  | { readonly type: "drain_started"; readonly reason: DrainReason }
  | { readonly type: "op_attempt"; readonly opId: string; readonly kind?: string; readonly attempt: number }
  | { readonly type: "op_sent"; readonly opId: string; readonly kind?: string; readonly replayed: boolean }
  | { readonly type: "op_conflict"; readonly opId: string; readonly code: string }
  | { readonly type: "op_retry"; readonly opId: string; readonly delayMs: number }
  | { readonly type: "op_failed"; readonly opId: string; readonly code: string }
  | { readonly type: "op_refused"; readonly opId: string; readonly code: string }
  | { readonly type: "stopped"; readonly reason: StopReason }
  | { readonly type: "backoff_scheduled"; readonly delayMs: number }
  | { readonly type: "drain_error"; readonly code: string }
  | { readonly type: "drain_finished"; readonly sent: number; readonly conflicts: number; readonly failed: number; readonly refused: number };

export interface DrainSummary {
  readonly reason: DrainReason;
  readonly state: SyncState;
  readonly sent: number;
  readonly conflicts: number;
  readonly failed: number;
  readonly refused: number;
  readonly retried: number;
  readonly stoppedBy: StopReason | null;
}
export interface DrainOptions {
  readonly reason?: DrainReason;
  /** Stop starting new operations after this many milliseconds (OS background budget). An operation already in flight finishes. */
  readonly deadlineMs?: number;
  /** Polled before every operation; true stops the drain (the OS signalled expiry). */
  readonly shouldStop?: () => boolean;
}

/** An operation that waits for a person. Never replayed by the engine. */
export interface AttentionItem {
  readonly laneId: string;
  readonly opId: string;
  readonly kind: "conflict" | "failed";
  readonly product: string;
  readonly opKind?: string;
  readonly clinical: boolean;
  readonly createdAt: string;
  readonly code: string;
  readonly envelope: ConflictEnvelope | null;
  /** What this person may choose (never includes a choice that overwrites a finalised or deleted record). */
  readonly resolutions: readonly Resolution[];
}
