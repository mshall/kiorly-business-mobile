import { createOfflineQueue, createDraftStore, createReadCache } from "../../../packages/offline/src";
import type { OfflineQueueConfig } from "../../../packages/offline/src";
import { createMemoryStorage, createTestVault } from "../../../packages/offline/src/testing";

export const OWNER = "nurse@x.test";
export const op = { product: "clinic", owner: OWNER, method: "POST" as const, path: "/nurse/patients/p1/vitals", body: { systolic: 120 }, label: "Vitals" };

export function makeQueue(over: Partial<OfflineQueueConfig> = {}) {
  const storage = createMemoryStorage();
  const vault = createTestVault();
  const queue = createOfflineQueue({ storage, vault, defaultClass: "D", ...over });
  return { storage, vault, queue };
}
export function makeDrafts(over: { isEnabled?: () => boolean } = {}) {
  const storage = createMemoryStorage();
  const vault = createTestVault();
  return { storage, vault, drafts: createDraftStore({ storage, vault, ...over }) };
}
export function makeCache(over: { isEnabled?: () => boolean; now?: () => number } = {}) {
  const storage = createMemoryStorage();
  const vault = createTestVault();
  return { storage, vault, cache: createReadCache({ storage, vault, ...over }) };
}
/** Same shape as the staff app's ApiError (the queue reads the shape, never the class). */
export class FakeApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, unknown>) { super(message); }
  get isNetwork() { return this.status === 0; }
  get isConflict() { return this.status === 409; }
  get retryable() { return this.status === 0 || this.status >= 500 || this.status === 429; }
}
