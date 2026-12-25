import type { HealthCachePort, HealthSample } from "./types";

export async function purgeCacheSafe(cache?: HealthCachePort): Promise<void> {
  if (!cache) return;
  try {
    await Promise.resolve(cache.clear());
  } catch {
    // cache failure never breaks a kill-switch or disconnect path
  }
}

export async function writeCacheSafe(cache: HealthCachePort | undefined, items: readonly HealthSample[]): Promise<void> {
  if (!cache) return;
  try {
    await Promise.resolve(cache.write(items));
  } catch {
    // best-effort class A cache; live result still returned
  }
}
