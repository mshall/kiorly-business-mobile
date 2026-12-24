import type { ConnectionClass, Random } from "./types";

export type JitterMode = "FULL" | "EQUAL" | "NONE";

export interface BackoffPolicy {
  readonly baseMs: number;
  readonly maxMs: number;
  readonly factor: number;
  readonly jitter: JitterMode;
  /** Total attempts including the first. */
  readonly maxAttempts: number;
}

/** Equal to the current Document Capture runner defaults (3 attempts, 500 ms base, doubling) plus a cap and jitter. */
export const DEFAULT_BACKOFF: BackoffPolicy = Object.freeze({ baseMs: 500, maxMs: 30_000, factor: 2, jitter: "FULL", maxAttempts: 3 });
/** A server `Retry-After` longer than this is clamped to it. */
export const MAX_RETRY_AFTER_MS = 120_000;

const safeRandom = (r: Random): number => { const v = r(); return typeof v === "number" && Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0.5; };

/** Spread a delay. FULL: anywhere from 0 to ms. EQUAL: from half of ms to ms. NONE: ms unchanged. */
export function applyJitter(ms: number, mode: JitterMode, random: Random = Math.random): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  if (mode === "NONE") return Math.floor(ms);
  const r = safeRandom(random);
  return Math.floor(mode === "FULL" ? r * ms : ms / 2 + (r * ms) / 2);
}

/** Delay before retry number `attempt` (1 is the wait after the first failure). Never exceeds `maxMs`; no overflow for any input. */
export function backoffDelayMs(attempt: number, policy: BackoffPolicy = DEFAULT_BACKOFF, random: Random = Math.random): number {
  const n = Number.isFinite(attempt) ? Math.max(1, Math.floor(attempt)) : 1;
  const exp = Math.min(n - 1, 60);
  const raw = Math.min(policy.maxMs, policy.baseMs * Math.pow(Math.max(1, policy.factor), exp));
  return applyJitter(Number.isFinite(raw) ? raw : policy.maxMs, policy.jitter, random);
}

/**
 * Drop-in `sleep` for a runner that already computes `base * 2^(attempt-1)` (the Document Capture `runUpload` option `sleep`):
 * the computed delay becomes the upper bound and jitter spreads it.
 */
export function createJitteredSleep(
  realSleep: (ms: number) => Promise<void>,
  options: { readonly jitter?: JitterMode; readonly maxMs?: number; readonly random?: Random } = {},
): (ms: number) => Promise<void> {
  const { jitter = "FULL", maxMs = DEFAULT_BACKOFF.maxMs, random = Math.random } = options;
  return (ms) => realSleep(applyJitter(Math.min(ms, maxMs), jitter, random));
}

export interface FailureInfo {
  /** false: the operation said it must not be retried. */
  readonly retryable?: boolean;
  readonly httpStatus?: number;
  /** Parsed `Retry-After`, in milliseconds. */
  readonly retryAfterMs?: number | null;
  /** false: the request never left the device. Anything else (true or absent) means it may have been applied. */
  readonly sent?: boolean;
}

export type RetryDecision =
  | { readonly action: "RETRY"; readonly delayMs: number }
  | { readonly action: "WAIT_FOR_NETWORK" }
  | { readonly action: "GIVE_UP"; readonly reason: "ATTEMPTS_EXHAUSTED" | "NOT_RETRYABLE" | "CLIENT_ERROR" | "NOT_IDEMPOTENT" };

export interface RetryInput {
  /** Attempts already made (the one that just failed counts). */
  readonly attempt: number;
  readonly connection: ConnectionClass;
  readonly failure: FailureInfo;
  /** true only when repeating the request cannot repeat its business effect (idempotency key, read, resumable chunk). */
  readonly idempotent: boolean;
  readonly policy?: BackoffPolicy;
  readonly random?: Random;
}

const RETRYABLE_4XX = new Set([408, 425, 429]);

/**
 * One decision for every caller. Offline never burns attempts. A request that may already have been applied is never repeated unless it is
 * idempotent: this keeps retries from repeating payments, prints or clinical writes.
 */
export function decideRetry(input: RetryInput): RetryDecision {
  const policy = input.policy ?? DEFAULT_BACKOFF;
  const { failure } = input;
  if (failure.retryable === false) return { action: "GIVE_UP", reason: "NOT_RETRYABLE" };
  const status = failure.httpStatus;
  if (typeof status === "number" && status >= 400 && status < 500 && !RETRYABLE_4XX.has(status)) return { action: "GIVE_UP", reason: "CLIENT_ERROR" };
  if (!input.idempotent && failure.sent !== false) return { action: "GIVE_UP", reason: "NOT_IDEMPOTENT" };
  if (input.connection === "OFFLINE") return { action: "WAIT_FOR_NETWORK" };
  if (input.attempt >= policy.maxAttempts) return { action: "GIVE_UP", reason: "ATTEMPTS_EXHAUSTED" };
  let delayMs = backoffDelayMs(input.attempt, policy, input.random);
  const ra = failure.retryAfterMs;
  if (typeof ra === "number" && Number.isFinite(ra) && ra >= 0) delayMs = Math.max(delayMs, Math.min(Math.floor(ra), MAX_RETRY_AFTER_MS)); // the server's wish is a floor
  return { action: "RETRY", delayMs };
}
