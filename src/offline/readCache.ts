// Last successful copy of each screen's data, for offline reading (class A). It can hold health and business data, so it is stored sealed (AES-256-GCM, key in
// Keychain / Keystore), expires after a day, and is wiped when a product session ends. The logic lives in `@kiorly/offline` (KUXF adoption, W381); this module wires
// the app's ports and keeps the old function names.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CACHE_PREFIX, MAX_CACHE_AGE_MS as MAX_AGE, cacheKey as ck, createReadCache } from "@kiorly/offline";
import { SEALED, open, seal } from "./vault";
import { KUXF_OFFLINE, isKuxfOn } from "@/lib/kuxfFlags";

export const MAX_CACHE_AGE_MS = MAX_AGE;
export const cacheKey = ck;

const cache = createReadCache({
  storage: {
    get: (k) => AsyncStorage.getItem(k),
    set: (k, v) => AsyncStorage.setItem(k, v),
    remove: (k) => AsyncStorage.removeItem(k),
    keys: async () => [...(await AsyncStorage.getAllKeys())],
    removeMany: (keys) => AsyncStorage.multiRemove(keys),
  },
  vault: { encryptsAtRest: true, isSealed: (s) => s.startsWith(SEALED), seal, open },
  prefix: CACHE_PREFIX,
  isEnabled: () => isKuxfOn(KUXF_OFFLINE), // kill switch: OFF stores no new copy; reading, expiry and the sign-out wipe (`clear`) are never gated
});

/** Best effort: when it cannot be encrypted it is not stored at all. */
export const writeCache = (key: string, data: unknown): Promise<void> => cache.write(key, data);
export const readCache = <T>(key: string, now = Date.now()): Promise<{ at: string; data: T } | null> => cache.read<T>(key, now);
/** One product's copies, or all of them. Never throws: sign-out must not fail because of the cache. */
export const clearReadCache = (product?: string): Promise<void> => cache.clear(product);
