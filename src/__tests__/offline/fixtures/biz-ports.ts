// Ports that wire @kiorly/offline the way the Biz app would use it. They exist so the EXISTING Biz offline tests can run unchanged against the package (KUXF-05).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createOfflineQueue, createReadCache, hasConflict } from "../../../../packages/offline/src";
import type { KeyValueStore, ListableStore, QueuedOp, VaultPort } from "../../../../packages/offline/src";

export const asyncStoragePort = (): ListableStore => ({
  get: (k) => AsyncStorage.getItem(k),
  set: (k, v) => AsyncStorage.setItem(k, v),
  remove: (k) => AsyncStorage.removeItem(k),
  keys: async () => [...(await AsyncStorage.getAllKeys())],
  removeMany: (ks) => AsyncStorage.multiRemove(ks),
});

/** The Biz `queue.ts` surface (module level functions plus its two test helpers) on top of one package queue instance. */
export function bizQueueFacade(storage: KeyValueStore, vault: VaultPort) {
  const queue = createOfflineQueue({ storage, vault, defaultClass: "D" });
  return {
    enqueue: queue.enqueue, flush: queue.flush, resolve: queue.resolve, loadQueue: queue.loadQueue, getQueue: queue.getQueue as () => QueuedOp[],
    snapshot: queue.snapshot, visibleQueue: queue.visibleQueue, setActiveOwners: queue.setActiveOwners, clearOwner: queue.clearOwner, unsentCount: queue.unsentCount,
    dependentsOf: queue.dependentsOf, subscribe: queue.subscribe, hasConflict,
    __resetForTests: queue.resetForTests, __unloadForTests: queue.unloadForTests,
  };
}

/** The Biz `readCache.ts` surface on top of one package cache instance. */
export function bizReadCacheFacade(storage: ListableStore, vault: VaultPort) {
  const c = createReadCache({ storage, vault });
  return { writeCache: c.write, readCache: c.read, clearReadCache: c.clear };
}
