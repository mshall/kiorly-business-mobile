import { DEFAULT_GRACE_SECONDS, MAX_GRACE_SECONDS } from "../constants";

/** Settings the lock persists. Nothing else: no biometric data, no user id, no device identifier. */
export interface LockSettings { readonly enabled: boolean; readonly graceSeconds: number }

/** Integer seconds in [0, MAX_GRACE_SECONDS]. Anything not a finite number (NaN, undefined, a string) falls back to the default. 0 means "lock whenever the app was backgrounded". */
export function normalizeGraceSeconds(raw: unknown): number {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return DEFAULT_GRACE_SECONDS;
  return Math.min(MAX_GRACE_SECONDS, Math.max(0, Math.floor(n)));
}

/**
 * Pure rule: lock when the app returns from background after at least `graceSeconds`.
 * Same boundary as the Business app today (equal counts as expired). Differences, both fail closed:
 * a clock that moved backwards (`now < backgroundedAt`) or a non-finite value locks instead of skipping the lock.
 */
export function shouldLock(enabled: boolean, backgroundedAt: number | null, now: number, graceSeconds: number): boolean {
  if (!enabled) return false;
  if (backgroundedAt == null) return false; // never went to background in this process: nothing to expire
  if (!Number.isFinite(backgroundedAt) || !Number.isFinite(now)) return true;
  const elapsed = now - backgroundedAt;
  if (elapsed < 0) return true;
  return elapsed >= normalizeGraceSeconds(graceSeconds) * 1000;
}

/** Stored enabled flag: only the exact "0" and a missing value mean off. A corrupt value means on (fail closed). */
export function parseEnabled(raw: string | null | undefined): boolean {
  if (raw == null) return false;
  return raw !== "0";
}
