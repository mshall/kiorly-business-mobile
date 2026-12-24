/**
 * Fakes for tests and fixtures only. Nothing here is a real vault: `createTestVault` is a reversible disguise (NOT encryption) so tests can prove the
 * queue stores what the vault returns and nothing readable. Apps provide the real vault port (Keychain / Keystore backed) in their own code.
 */
import type { ListableStore, VaultPort } from "./types";

export function createMemoryStorage(initial: Record<string, string> = {}): ListableStore & { dump(): Record<string, string>; failNextSet(e?: Error): void } {
  const m = new Map<string, string>(Object.entries(initial));
  let failSet: Error | null = null;
  return {
    async get(k) { return m.get(k) ?? null; },
    async set(k, v) { if (failSet) { const e = failSet; failSet = null; throw e; } m.set(k, v); },
    async remove(k) { m.delete(k); },
    async keys() { return [...m.keys()]; },
    async removeMany(ks) { ks.forEach((k) => m.delete(k)); },
    dump: () => Object.fromEntries(m),
    failNextSet: (e = new Error("storage")) => { failSet = e; },
  };
}

export const TEST_SEALED_PREFIX = "enc-test:";
export function createTestVault(o: { failSeal?: Error | null; failOpen?: Error | null } = {}): VaultPort & { failNextSeal(e?: Error): void; failNextOpen(e?: Error): void; forgetKey(): void } {
  let failSeal = o.failSeal ?? null, failOpen = o.failOpen ?? null, keyGone = false;
  const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
  const unb64 = (s: string) => decodeURIComponent(escape(atob(s)));
  return {
    encryptsAtRest: true,
    isSealed: (s) => s.startsWith(TEST_SEALED_PREFIX),
    async seal(text) { if (failSeal) { const e = failSeal; failSeal = null; throw e; } return TEST_SEALED_PREFIX + b64(text); },
    async open(stored) {
      if (failOpen) { const e = failOpen; failOpen = null; throw e; }
      if (!stored.startsWith(TEST_SEALED_PREFIX)) return stored;
      if (keyGone) return null;
      try { return unb64(stored.slice(TEST_SEALED_PREFIX.length)); } catch { return null; }
    },
    failNextSeal: (e = new Error("keystore")) => { failSeal = e; },
    failNextOpen: (e = new Error("locked")) => { failOpen = e; },
    forgetKey: () => { keyGone = true; },
  };
}

/** A vault that does not encrypt (what web development has). The queue refuses it unless the config opts in with `allowPlaintextStore`. */
export function createPlaintextVaultForDevelopment(): VaultPort {
  return { encryptsAtRest: false, isSealed: () => false, seal: async (t) => t, open: async (s) => s };
}
