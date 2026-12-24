import { OfflineError } from "./errors";
import { uid } from "./ids";
import type { OfflineQueue } from "./queue";
import type { HttpMethod, KeyValueStore, QueuedOp, VaultPort } from "./types";

/** A class C draft. It is NOT a record: nothing about it is known to a server until a person submits it and the server validates it. */
export interface Draft<P extends string = string> {
  id: string;
  owner: string;
  product: P;
  /** Operation kind of the eventual submission (a class C kind). */
  kind: string;
  /** Free-form draft content (kept only inside the vault). */
  payload: unknown;
  /** Server revision the draft was started from (null for a new record). */
  baseRevision: string | null;
  /** Stable per draft, so a submission retried after a dropped connection can never create two records. */
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  status: "draft" | "queued";
  /** Id of the queued submission, when there is one. */
  queuedOpId?: string;
}

export interface DraftStoreConfig {
  storage: KeyValueStore;
  vault: VaultPort;
  storageKey?: string;
  allowPlaintextStore?: boolean;
  isEnabled?: () => boolean;
  now?: () => Date;
  newId?: () => string;
}

export interface SubmitInput {
  /** Must be exactly `true`: set by the screen only after a person pressed "submit" on the reviewed draft. */
  humanConfirmed: boolean;
  method: HttpMethod;
  /** Where the server validates and stores it. */
  path: string;
  label: string;
  /** GET path of the current server copy for the base-revision check (default: the same path). */
  readPath?: string;
  field?: string;
  resourceKey?: string;
}

/** Class C store: encrypted drafts per owner, a base revision on every draft, submission only on explicit human confirmation. */
export function createDraftStore<P extends string = string>(cfg: DraftStoreConfig) {
  const KEY = cfg.storageKey ?? "kw-offline-drafts-v1";
  const now = cfg.now ?? (() => new Date());
  const newId = cfg.newId ?? uid;
  let drafts: Draft<P>[] = [];
  let loaded = false;
  let loading: Promise<void> | null = null;
  let writing: Promise<void> = Promise.resolve();
  const persist = () => (writing = writing.catch(() => {}).then(async () => cfg.storage.set(KEY, await cfg.vault.seal(JSON.stringify(drafts)))));

  async function read() {
    const raw = await cfg.storage.get(KEY);
    const text = raw ? await cfg.vault.open(raw) : null; // a vault error throws: stay unloaded, never overwrite what is stored
    let stored: Draft<P>[] = [];
    try { const p = text ? JSON.parse(text) : []; stored = Array.isArray(p) ? p : []; } catch { stored = []; }
    drafts = stored; loaded = true;
  }
  async function load() {
    if (!loaded) await (loading ??= read().catch(() => {}).finally(() => { loading = null; }));
    if (!loaded) throw new OfflineError("OFFLINE_STORE_UNAVAILABLE");
  }
  const guard = () => {
    if (cfg.isEnabled && cfg.isEnabled() === false) throw new OfflineError("OFFLINE_DISABLED");
    if (!cfg.vault.encryptsAtRest && !cfg.allowPlaintextStore) throw new OfflineError("OFFLINE_VAULT_UNENCRYPTED");
  };

  return {
    /** Creates or updates a draft. Saving is never submitting. */
    async save(input: { id?: string; owner: string; product: P; kind: string; payload: unknown; baseRevision: string | null }): Promise<Draft<P>> {
      guard();
      if (!input.owner) throw new OfflineError("OFFLINE_OWNER_REQUIRED");
      await load();
      const t = now().toISOString();
      const prev = input.id ? drafts.find((d) => d.id === input.id) : undefined;
      if (prev && prev.owner !== input.owner) throw new OfflineError("OFFLINE_DRAFT_NOT_FOUND"); // never touch another person's draft
      if (prev && prev.status === "queued") throw new OfflineError("OFFLINE_DRAFT_LOCKED"); // already submitted: the queued copy is what the server will validate
      const next: Draft<P> = prev
        ? { ...prev, payload: input.payload, kind: input.kind, baseRevision: input.baseRevision, updatedAt: t }
        : { id: input.id ?? newId(), owner: input.owner, product: input.product, kind: input.kind, payload: input.payload, baseRevision: input.baseRevision, idempotencyKey: newId() + newId(), createdAt: t, updatedAt: t, status: "draft" };
      const before = drafts;
      drafts = prev ? drafts.map((d) => (d.id === next.id ? next : d)) : [...drafts, next];
      try { await persist(); } catch (e) { drafts = before; throw e; }
      return next;
    },
    async get(owner: string, id: string): Promise<Draft<P> | undefined> { await load(); return drafts.find((d) => d.id === id && d.owner === owner); },
    async list(owner: string, product?: P): Promise<Draft<P>[]> { await load(); return drafts.filter((d) => d.owner === owner && (!product || d.product === product)); },
    async discard(owner: string, id: string): Promise<boolean> {
      await load();
      const d = drafts.find((x) => x.id === id && x.owner === owner);
      if (!d) return false;
      const before = drafts; drafts = drafts.filter((x) => x.id !== id);
      try { await persist(); } catch (e) { drafts = before; throw e; }
      return true;
    },
    /**
     * Turns a reviewed draft into a class C queued submission (base-revision precondition, idempotency key, human review flag).
     * Refuses unless `humanConfirmed === true`. The draft stays on the device, marked queued, until the server accepts it (`attach`) or a person discards it.
     */
    async submit(queue: OfflineQueue<P>, owner: string, id: string, s: SubmitInput): Promise<QueuedOp<P>> {
      if (s.humanConfirmed !== true) throw new OfflineError("OFFLINE_REVIEW_REQUIRED");
      await load();
      const d = drafts.find((x) => x.id === id && x.owner === owner);
      if (!d) throw new OfflineError("OFFLINE_DRAFT_NOT_FOUND");
      if (d.status === "queued") { const existing = d.queuedOpId ? queue.getQueue().find((o) => o.id === d.queuedOpId) : undefined; if (existing) return existing; }
      const op = await queue.enqueue({
        product: d.product, owner: d.owner, method: s.method, path: s.path, body: d.payload, label: s.label,
        kind: d.kind, opClass: "C", idempotencyKey: d.idempotencyKey, reviewedByHuman: true,
        precondition: { path: s.readPath ?? s.path, field: s.field, base: d.baseRevision },
        ...(s.resourceKey ? { resourceKey: s.resourceKey } : {}),
      });
      const before = drafts;
      drafts = drafts.map((x) => (x.id === id ? { ...x, status: "queued", queuedOpId: op.id, updatedAt: now().toISOString() } : x));
      try { await persist(); } catch (e) { drafts = before; throw e; }
      return op;
    },
    /** Removes a draft once the server accepted its submission. Returns the unsubscribe function. */
    attach(queue: OfflineQueue<P>): () => void {
      return queue.onSent((op) => {
        const d = drafts.find((x) => x.queuedOpId === op.id);
        if (!d) return;
        drafts = drafts.filter((x) => x.id !== d.id);
        void persist().catch(() => {});
      });
    },
    /** Deletes the drafts of one person (optionally one product): the sign-out path, after the screen warned about unsent drafts. */
    async clearOwner(owner: string, product?: P): Promise<void> { await load(); drafts = drafts.filter((d) => d.owner !== owner || (!!product && d.product !== product)); await persist(); },
    unsentCount(owner: string, product?: P): number { return drafts.filter((d) => d.owner === owner && (!product || d.product === product)).length; },
    resetForTests: () => { drafts = []; loaded = true; loading = null; writing = Promise.resolve(); },
    unloadForTests: () => { drafts = []; loaded = false; loading = null; },
  };
}
export type DraftStore<P extends string = string> = ReturnType<typeof createDraftStore<P>>;
