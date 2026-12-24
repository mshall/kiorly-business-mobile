import { planTempCleanup, TEMP_FILE_MAX_AGE_MS } from "../tempfiles";
import type { TempFileStore } from "../runtime/ports";
import type { TempFileRef } from "../types";

/** Files left behind by a process that no longer exists. On app start nothing from a previous run is still in use, so every file not owned by an active request goes. */
export function planStartupSweep(refs: readonly TempFileRef[], activeRequestIds: ReadonlySet<string>): TempFileRef[] {
  return refs.filter((r) => r.state !== "DELETED" && !activeRequestIds.has(r.requestId));
}

export interface SweepOptions { readonly nowMs: number; readonly startup?: boolean; readonly activeRequestIds?: ReadonlySet<string>; readonly maxAgeMs?: number }

/**
 * Deletes orphaned temp files. Call with `startup: true` once when the app starts (a crash or a kill leaves files), and periodically or on foreground with
 * the age rule (`TEMP_FILE_MAX_AGE_MS`, 15 minutes). Files of active requests are only removed by the age rule. Returns how many were deleted. Never reads file content.
 */
export async function sweepTempFiles(store: TempFileStore, o: SweepOptions): Promise<number> {
  const all = await store.list();
  const active = o.activeRequestIds ?? new Set<string>();
  const byAge = planTempCleanup(all, o.nowMs, o.maxAgeMs ?? TEMP_FILE_MAX_AGE_MS);
  const targets = new Map<string, TempFileRef>();
  for (const r of byAge) targets.set(r.handle, r);
  if (o.startup) for (const r of planStartupSweep(all, active)) targets.set(r.handle, r);
  let n = 0;
  for (const r of targets.values()) { try { await store.delete(r); n++; } catch { /* kept; the next sweep retries */ } }
  return n;
}
