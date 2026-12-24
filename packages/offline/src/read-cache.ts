import type { ListableStore, VaultPort } from "./types";

export const MAX_CACHE_AGE_MS = 24 * 3600 * 1000;
export const CACHE_PREFIX = "kw-cache:";
export const cacheKey = (product: string, path: string, query?: unknown) => `${CACHE_PREFIX}${product}:${path}:${JSON.stringify(query ?? {})}`;

export interface ReadCacheConfig {
  storage: ListableStore;
  vault: VaultPort;
  prefix?: string;
  maxAgeMs?: number;
  /** Explicit opt-in to store without encryption (web development only). Without it nothing is stored when the vault does not encrypt. */
  allowPlaintextStore?: boolean;
  /** Kill switch (`kuxf.offline`). false: nothing new is cached; reading and purging continue. */
  isEnabled?: () => boolean;
  now?: () => number;
}

/**
 * Class A: the last successful copy of each screen's data, for offline reading. It can hold health and business data, so the vault port encrypts it,
 * it expires (default one day), and it is wiped when a product session ends (`clear`). Read only: nothing here can be sent to a server.
 */
export function createReadCache(cfg: ReadCacheConfig) {
  const PREFIX = cfg.prefix ?? CACHE_PREFIX;
  const maxAge = cfg.maxAgeMs ?? MAX_CACHE_AGE_MS;
  const nowMs = cfg.now ?? (() => Date.now());
  return {
    /** Best effort: when it cannot be encrypted (or the kill switch is off) it is not stored at all. */
    async write(key: string, data: unknown): Promise<void> {
      if (cfg.isEnabled && cfg.isEnabled() === false) return;
      if (!cfg.vault.encryptsAtRest && !cfg.allowPlaintextStore) return;
      try { await cfg.storage.set(key, await cfg.vault.seal(JSON.stringify({ at: new Date(nowMs()).toISOString(), data }))); } catch { /* no offline copy */ }
    },
    async read<T>(key: string, at = nowMs()): Promise<{ at: string; data: T } | null> {
      try {
        const raw = await cfg.storage.get(key);
        const text = raw ? await cfg.vault.open(raw) : null;
        if (!text) return null;
        const c = JSON.parse(text) as { at: string; data: T };
        return at - new Date(c.at).getTime() < maxAge ? c : null;
      } catch { return null; }
    },
    /** One product's copies, or all of them. Never throws: sign-out must not fail because of the cache. */
    async clear(product?: string): Promise<void> {
      try {
        const prefix = product ? `${PREFIX}${product}:` : PREFIX;
        const keys = (await cfg.storage.keys()).filter((k) => k.startsWith(prefix));
        if (keys.length) await cfg.storage.removeMany(keys);
      } catch { /* nothing to clear */ }
    },
  };
}
export type ReadCache = ReturnType<typeof createReadCache>;
