import type { KeyValueStore, VaultPort } from "../../../packages/offline/src/types";
import type { DraftPersistencePort, DraftVaultPort, KeyValueStorePort, OfflineSafetyClass } from "../../../packages/smart-forms/src/types";
import { createManualClock, createMemoryDraftPersistence, createSequentialIds } from "../../../packages/smart-forms/src/testing";
import { createSmartForm } from "../../../packages/smart-forms/src";

export const OWNER = "staff-owner-synthetic-1";
export const BASE_VALUES = { note: "base note", vitals: { pulse: 80 }, tags: ["a"] as string[] };

type MemPersistence = ReturnType<typeof createMemoryDraftPersistence>;
export function makePersistence(): MemPersistence { return createMemoryDraftPersistence(); }

export interface MakeFormOptions<T extends Record<string, unknown>, P extends DraftPersistencePort = MemPersistence> {
  persistence?: P;
  owner?: string;
  opClass?: OfflineSafetyClass;
  category?: string;
  baseRevision?: string | null;
  initialValues?: T;
  isEnabled?: () => boolean;
  validate?: (values: T) => Record<string, string>;
  debounceMs?: number;
  maxWaitMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  maxAttempts?: number;
}

export function makeForm<T extends Record<string, unknown> = Record<string, unknown>, P extends DraftPersistencePort = MemPersistence>(options: MakeFormOptions<T, P> = {}) {
  const clock = createManualClock(1_000_000);
  const ids = createSequentialIds("id");
  const persistence = (options.persistence ?? createMemoryDraftPersistence()) as unknown as P;
  const initialValues = options.initialValues ?? (BASE_VALUES as unknown as T);
  const form = createSmartForm<T>({
    formId: "visit-note",
    owner: options.owner ?? OWNER,
    product: "clinic",
    kind: "visit-note.draft-save",
    initialValues,
    baseRevision: options.baseRevision === undefined ? "rev-1" : options.baseRevision,
    opClass: options.opClass,
    category: options.category,
    persistence,
    now: clock.now,
    newId: ids.next,
    isEnabled: options.isEnabled,
    validate: options.validate,
    debounceMs: options.debounceMs ?? 500,
    maxWaitMs: options.maxWaitMs ?? 2000,
    retryBaseMs: options.retryBaseMs ?? 100,
    retryMaxMs: options.retryMaxMs ?? 400,
    maxAttempts: options.maxAttempts ?? 3,
  });
  return { form, clock, ids, persistence };
}

export function assertOfflinePortCompatibility(storage: KeyValueStore, vault: VaultPort): { storage: KeyValueStorePort; vault: DraftVaultPort } {
  return { storage, vault };
}
