import { SmartFormsError } from "./errors";
import { canonicalJson, cloneJson } from "./json";
import type { DraftPersistencePort, DraftPersistenceSaveInput, DraftVaultPort, KeyValueStorePort, PersistedFormDraft } from "./types";

export const DEFAULT_SMART_FORMS_STORAGE_KEY = "kiorly-smart-forms-drafts-v1";

export interface VaultDraftPersistenceConfig {
  storage: KeyValueStorePort;
  vault: DraftVaultPort;
  storageKey?: string;
}

/**
 * DraftPersistencePort over an injected encrypted vault port and key-value storage port (zero storage/crypto implementation of its own).
 * Single shared instance per storage key gives serialized compare-and-set on this client. Unreadable stored data is never treated as empty and never overwritten.
 */
export function createVaultDraftPersistence(cfg: VaultDraftPersistenceConfig): DraftPersistencePort {
  const KEY = cfg.storageKey ?? DEFAULT_SMART_FORMS_STORAGE_KEY;
  let tail: Promise<void> = Promise.resolve();
  const enqueue = <R>(job: () => Promise<R>): Promise<R> => {
    const p = tail.then(job, job);
    tail = p.then(() => undefined, () => undefined);
    return p;
  };

  const readAllUnlocked = async (): Promise<PersistedFormDraft[]> => {
    if (!cfg.vault || cfg.vault.encryptsAtRest !== true) throw new SmartFormsError("SMART_FORMS_VAULT_UNENCRYPTED");
    const raw = await cfg.storage.get(KEY);
    if (raw === null || raw === undefined) return [];
    let text: string | null;
    try {
      text = await cfg.vault.open(raw);
    } catch (e) {
      throw e;
    }
    if (text === null || text === undefined) throw new SmartFormsError("SMART_FORMS_VAULT_UNREADABLE");
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new SmartFormsError("SMART_FORMS_VAULT_UNREADABLE"); }
    if (!Array.isArray(parsed)) throw new SmartFormsError("SMART_FORMS_VAULT_UNREADABLE");
    for (const d of parsed) {
      if (!d || typeof d !== "object" || typeof (d as PersistedFormDraft).owner !== "string" || typeof (d as PersistedFormDraft).formId !== "string" || !Number.isInteger((d as PersistedFormDraft).revision)) {
        throw new SmartFormsError("SMART_FORMS_VAULT_UNREADABLE");
      }
    }
    return parsed as PersistedFormDraft[];
  };

  const writeAllUnlocked = async (items: PersistedFormDraft[]): Promise<void> => {
    if (!cfg.vault || cfg.vault.encryptsAtRest !== true) throw new SmartFormsError("SMART_FORMS_VAULT_UNENCRYPTED");
    const sealed = await cfg.vault.seal(JSON.stringify(items));
    await cfg.storage.set(KEY, sealed);
  };

  return {
    async load(owner, formId) {
      return enqueue(async () => {
        const items = await readAllUnlocked();
        const found = items.find((d) => d.owner === owner && d.formId === formId);
        return found ? cloneJson(found) : null;
      });
    },
    async save(input: DraftPersistenceSaveInput) {
      return enqueue(async () => {
        canonicalJson(input.values);
        const items = await readAllUnlocked();
        const idx = items.findIndex((d) => d.owner === input.owner && d.formId === input.formId);
        const prev = idx >= 0 ? items[idx]! : undefined;
        const curRev = prev ? prev.revision : null;
        if (curRev !== input.expectedRevision) throw new SmartFormsError("SMART_FORMS_CONFLICT");
        const next: PersistedFormDraft = {
          owner: input.owner,
          formId: input.formId,
          product: input.product,
          kind: input.kind,
          values: cloneJson(input.values),
          baseRevision: input.baseRevision,
          revision: curRev === null ? 1 : curRev + 1,
          idempotencyKey: prev ? prev.idempotencyKey : input.idempotencyKey,
          createdAtMs: prev ? prev.createdAtMs : input.nowMs,
          updatedAtMs: prev ? Math.max(input.nowMs, prev.updatedAtMs) : input.nowMs,
        };
        const nextItems = idx >= 0 ? items.map((d, i) => (i === idx ? next : d)) : [...items, next];
        await writeAllUnlocked(nextItems);
        return cloneJson(next);
      });
    },
    async remove(owner, formId) {
      return enqueue(async () => {
        const items = await readAllUnlocked();
        const nextItems = items.filter((d) => !(d.owner === owner && d.formId === formId));
        if (nextItems.length === items.length) return false;
        await writeAllUnlocked(nextItems);
        return true;
      });
    },
  };
}
