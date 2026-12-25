import type { BackoffPolicy, JitterMode } from "./types";

function applyJitter(ms: number, mode: JitterMode, random: () => number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  if (mode === "NONE") return Math.floor(ms);
  const v = random();
  const r = typeof v === "number" && Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0.5;
  return Math.floor(mode === "FULL" ? r * ms : ms / 2 + (r * ms) / 2);
}

export function computeBackoffDelay(attempt: number, policy: BackoffPolicy, random: () => number = () => 0.5): number {
  const n = Number.isFinite(attempt) ? Math.max(1, Math.floor(attempt)) : 1;
  const exp = Math.min(n - 1, 60);
  const raw = Math.min(policy.maxMs, policy.baseMs * Math.pow(Math.max(1, policy.factor), exp));
  return applyJitter(Number.isFinite(raw) ? raw : policy.maxMs, policy.jitter, random);
}
