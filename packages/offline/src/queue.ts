import { CLASS_RULES, isOnlineOnlyCategory, resolveQueueClass, type OperationRegistry } from "./classes";
import { OfflineError } from "./errors";
import { uid } from "./ids";
import type {
  EnqueueInput, ErrorClassification, KeyValueStore, QueueClass, QueuedOp, Precondition, Reader, Transport, VaultPort,
} from "./types";

/** A server copy is newer than the base the user edited from => conflict (never silently overwrite clinical data). */
export const hasConflict = (pre: Precondition | undefined, server: Record<string, unknown> | null): boolean => {
  if (!pre || pre.base == null || !server) return false;
  const cur = server[pre.field ?? "updatedAt"];
  return cur != null && String(cur) !== String(pre.base);
};

/**
 * Default reading of a transport failure. It looks at the shape the staff apps' ApiError already has
 * (`isNetwork`, `isConflict`, `retryable`, `code`, `details`), so no app class is imported here.
 * Anything it does not recognise is `rejected` (needs the user), never retried blindly.
 */
export const defaultClassifyError = (e: unknown): ErrorClassification => {
  const x = (e && typeof e === "object" ? e : {}) as { isNetwork?: unknown; isConflict?: unknown; retryable?: unknown; code?: unknown; message?: unknown; details?: unknown };
  if (x.isNetwork === true) return { kind: "network" };
  if (x.isConflict === true) return { kind: "conflict", code: typeof x.code === "string" ? x.code : undefined, details: x.details ?? null };
  if (x.retryable === true) return { kind: "retryable", message: typeof x.message === "string" ? x.message : undefined };
  return { kind: "rejected", message: typeof x.message === "string" ? x.message : "ERROR" };
};

export interface OfflineQueueConfig {
  storage: KeyValueStore;
  /** Encryption at rest. Required: there is no default vault, so nothing is ever stored in the clear by accident. */
  vault: VaultPort;
  /** Storage key; the default matches the key the Biz queue has always used, so its stored queue is read as is. */
  storageKey?: string;
  /** Class given to an op that names neither a class nor a registered kind. When absent such an op is refused (OFFLINE_CLASS_REQUIRED). */
  defaultClass?: QueueClass;
  /** Class given to ops stored before classes existed (default D: they were the queueable allow-list of the staff app). */
  legacyClass?: QueueClass;
  /** When set, an op naming a `kind` that is not registered is refused. */
  registry?: OperationRegistry;
  classifyError?: (e: unknown) => ErrorClassification;
  /** Attempts for a retryable failure before the op becomes `failed` (default 6). */
  maxAttempts?: number;
  /** Explicit opt-in to store without encryption (web development only). Without it a vault that does not encrypt refuses every enqueue. */
  allowPlaintextStore?: boolean;
  /** Body fields stripped by `keepMine` so a server-side base-revision guard does not reject the replay again (default `baseUpdatedAt`). */
  baseGuardFields?: readonly string[];
  /** Kill switch (`kuxf.offline`). false: enqueue is refused with OFFLINE_DISABLED; replay and resolution of what is already stored continue, nothing is discarded. */
  isEnabled?: () => boolean;
  now?: () => Date;
  newId?: () => string;
}

export interface FlushResult { sent: number; conflicts: number; failed: number; offline: boolean; refused: number }
export interface QueueSnapshot { total: number; pending: number; failed: number; conflicts: number; syncing: boolean; lastSyncAt: string | null }
export type ResolveAction = "keepMine" | "retry" | "discard";

/** `P` is the app's own product union (for example "clinic" | "lab"); it only narrows the types. */
export function createOfflineQueue<P extends string = string>(cfg: OfflineQueueConfig) {
  const KEY = cfg.storageKey ?? "kw-offline-queue-v1";
  const MAX_ATTEMPTS = cfg.maxAttempts ?? 6;
  const classify = cfg.classifyError ?? defaultClassifyError;
  const now = cfg.now ?? (() => new Date());
  const newId = cfg.newId ?? uid;
  const legacy: QueueClass = cfg.legacyClass ?? "D";
  const guardFields = cfg.baseGuardFields ?? ["baseUpdatedAt"];
  const enabled = () => (cfg.isEnabled ? cfg.isEnabled() !== false : true);

  type Listener = () => void;
  let ops: QueuedOp<P>[] = [];
  let loaded = false;
  let flushing = false;
  let lastSyncAt: string | null = null;
  const listeners = new Set<Listener>();
  const sentListeners = new Set<(op: QueuedOp<P>) => void>();
  const emit = () => listeners.forEach((l) => l());

  let loading: Promise<void> | null = null;
  let writing: Promise<void> = Promise.resolve();
  /** Encrypted writes in call order; each writes the queue as it is when its turn comes, so an older state never lands on a newer one. */
  const persist = () => (writing = writing.catch(() => {}).then(async () => cfg.storage.set(KEY, await cfg.vault.seal(JSON.stringify(ops)))));

  /** Whose ops screens may show: the signed-in staff only (null = not yet known). */
  let activeOwners: string[] | null = null;
  const setActiveOwners = (owners: string[] | null) => { activeOwners = owners; emit(); };
  const visibleQueue = () => (activeOwners ? ops.filter((o) => activeOwners!.includes(o.owner)) : ops);

  const normalise = (o: QueuedOp<P>): QueuedOp<P> => (o.opClass ? o : { ...o, opClass: legacy });

  async function read() {
    const raw = await cfg.storage.get(KEY);
    const text = raw ? await cfg.vault.open(raw) : null; // a vault error throws: stay unloaded and try again, never overwrite what is stored
    let stored: QueuedOp<P>[] = [];
    try { const parsed = text ? JSON.parse(text) : []; stored = Array.isArray(parsed) ? (parsed as QueuedOp<P>[]) : []; } catch { stored = []; }
    ops = stored.map(normalise); loaded = true;
    if (raw && text && cfg.vault.encryptsAtRest && !cfg.vault.isSealed(raw)) await persist().catch(() => {}); // move a plain-text queue under encryption
    emit();
  }
  async function loadQueue(): Promise<QueuedOp<P>[]> {
    if (!loaded) await (loading ??= read().catch(() => {}).finally(() => { loading = null; }));
    return ops;
  }
  const subscribe = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };
  /** Called once for each op the server accepted (used to settle class C drafts). A listener error never breaks the replay. */
  const onSent = (l: (op: QueuedOp<P>) => void) => { sentListeners.add(l); return () => { sentListeners.delete(l); }; };
  const getQueue = () => ops;
  const snapshot = (): QueueSnapshot => {
    const mine = visibleQueue();
    return {
      total: mine.length,
      pending: mine.filter((o) => o.status === "pending").length,
      failed: mine.filter((o) => o.status === "failed").length,
      conflicts: mine.filter((o) => o.status === "conflict").length,
      syncing: flushing,
      lastSyncAt,
    };
  };

  const patchOp = (id: string, patch: Partial<QueuedOp<P>>) => { ops = ops.map((o) => (o.id === id ? { ...o, ...patch } : o)); };
  const remove = (id: string) => { ops = ops.filter((o) => o.id !== id); };

  async function enqueue(input: EnqueueInput<P>): Promise<QueuedOp<P>> {
    if (!enabled()) throw new OfflineError("OFFLINE_DISABLED");
    const method = String(input.method ?? "").toUpperCase();
    if (!method || method === "GET" || method === "HEAD") throw new OfflineError("OFFLINE_NOT_A_WRITE");
    if (!input.owner) throw new OfflineError("OFFLINE_OWNER_REQUIRED");
    const cls = resolveQueueClass(input, { registry: cfg.registry, defaultClass: cfg.defaultClass });
    const rule = CLASS_RULES[cls];
    if (rule.basePrecondition && !input.precondition) throw new OfflineError("OFFLINE_PRECONDITION_REQUIRED");
    if (rule.humanReview && input.reviewedByHuman !== true) throw new OfflineError("OFFLINE_REVIEW_REQUIRED");
    if (!cfg.vault.encryptsAtRest && !cfg.allowPlaintextStore) throw new OfflineError("OFFLINE_VAULT_UNENCRYPTED");
    await loadQueue();
    if (!loaded) throw new OfflineError("OFFLINE_STORE_UNAVAILABLE");
    const { opClass: _ignored, idempotencyKey, ...rest } = input;
    void _ignored;
    const op: QueuedOp<P> = { ...rest, opClass: cls, id: newId(), idempotencyKey: idempotencyKey || newId() + newId(), createdAt: now().toISOString(), attempts: 0, status: "pending" };
    ops = [...ops, op];
    try { await persist(); } catch (e) { remove(op.id); throw e; } // not saved on the phone: say so instead of "queued"
    emit();
    return op;
  }

  /**
   * Replays pending ops oldest-first for `owner`. Stops at a network failure (still offline). Per-op outcome:
   * 2xx -> removed; precondition mismatch / 409 -> `conflict` (parked for a person, never retried by the queue);
   * other 4xx -> `failed` (needs the user); 5xx or 429 -> retry (attempts++); a stored op that is class E or an online-only category -> refused, never sent.
   */
  async function flush(opts: { owner: string; send: Transport<P>; read?: Reader<P> }): Promise<FlushResult> {
    await loadQueue();
    if (flushing) return { sent: 0, conflicts: 0, failed: 0, offline: false, refused: 0 };
    flushing = true; emit();
    let sent = 0, conflicts = 0, failed = 0, refused = 0, offline = false;
    try {
      for (const op of [...ops]) {
        if (op.owner !== opts.owner || op.status !== "pending") continue;
        if (op.after && ops.some((o) => o.id === op.after)) continue; // its prerequisite is still queued (or in conflict): wait
        if (op.resourceKey) {
          const at = ops.findIndex((o) => o.id === op.id);
          if (ops.some((o, i) => i < at && o.owner === op.owner && o.resourceKey === op.resourceKey)) continue; // an earlier op on the same record is still unsettled: never overtake it
        }
        const cls = (op.opClass ?? legacy) as string;
        if ((op.category && isOnlineOnlyCategory(op.category)) || cls === "E" || !(CLASS_RULES as Record<string, { queueable: boolean }>)[cls]?.queueable) {
          patchOp(op.id, { status: "failed", error: "OFFLINE_CLASS_E_REFUSED" }); failed++; refused++; continue; // defence in depth: a stored online-only op is never replayed
        }
        try {
          if (op.precondition && opts.read) {
            const server = await opts.read(op.product, op.precondition.path);
            if (hasConflict(op.precondition, server)) { patchOp(op.id, { status: "conflict", serverState: server, error: "SERVER_CHANGED" }); conflicts++; continue; }
          }
          await opts.send(op);
          remove(op.id); sent++;
          sentListeners.forEach((l) => { try { l(op); } catch { /* a listener never breaks the replay */ } });
        } catch (e) {
          const c = classify(e);
          if (c.kind === "network") { offline = true; break; }
          if (c.kind === "conflict") { patchOp(op.id, { status: "conflict", serverState: c.details ?? null, error: c.code }); conflicts++; }
          else if (c.kind === "retryable") { const attempts = op.attempts + 1; patchOp(op.id, attempts >= MAX_ATTEMPTS ? { status: "failed", attempts, error: c.message } : { attempts, error: c.message }); if (attempts >= MAX_ATTEMPTS) failed++; }
          else { patchOp(op.id, { status: "failed", attempts: op.attempts + 1, error: c.message ?? "ERROR" }); failed++; }
        }
      }
      if (!offline) lastSyncAt = now().toISOString();
    } finally { flushing = false; await persist(); emit(); }
    return { sent, conflicts, failed, offline, refused };
  }

  /** Conflict / failure resolution, always a person's decision. keepMine = replay with a fresh base (the user decided their edit wins; the server copy is shown first), retry = try again, discard = drop it. */
  async function resolve(id: string, action: ResolveAction, o: { confirmClinical?: boolean } = {}): Promise<boolean> {
    await loadQueue();
    if (action === "discard") {
      const op = ops.find((x) => x.id === id);
      if (op?.clinical && !o.confirmClinical) return false;
      // ops chained after a discarded one are dropped with it (a sign-off without its record edit would sign the wrong version)
      const drop = new Set([id]); let grew = true;
      while (grew) { grew = false; for (const x of ops) if (x.after && drop.has(x.after) && !drop.has(x.id)) { drop.add(x.id); grew = true; } }
      ops = ops.filter((x) => !drop.has(x.id));
    } else {
      const op = ops.find((x) => x.id === id);
      const body = action === "keepMine" && op && op.body && typeof op.body === "object" && !Array.isArray(op.body) ? Object.fromEntries(Object.entries(op.body as Record<string, unknown>).filter(([k]) => !guardFields.includes(k))) : undefined;
      // only keepMine (the person decided their edit wins) drops the base-revision check; a plain retry keeps it, so a record that moved is parked again instead of overwritten
      patchOp(id, { status: "pending", error: undefined, serverState: undefined, attempts: 0, ...(action === "keepMine" ? { precondition: undefined } : {}), ...(body ? { body } : {}) });
    }
    await persist(); emit();
    return true;
  }

  /** Ops that depend on `id` (shown before a discard). */
  const dependentsOf = (id: string) => ops.filter((x) => x.after === id);
  /** Deletes the unsent ops of one person (optionally of one product only: the same e-mail may be signed in to several). */
  async function clearOwner(owner?: string, product?: P) { await loadQueue(); ops = owner ? ops.filter((o) => o.owner !== owner || (!!product && o.product !== product)) : []; await persist(); emit(); }
  const unsentCount = (owner: string, product: P) => ops.filter((o) => o.owner === owner && o.product === product).length;

  return {
    loadQueue, enqueue, flush, resolve, getQueue, visibleQueue, setActiveOwners, snapshot, subscribe, onSent, dependentsOf, clearOwner, unsentCount,
    /** Test helpers: reset to an empty loaded queue, or forget the loaded copy so the next call reads storage again. */
    resetForTests: () => { ops = []; loaded = true; loading = null; writing = Promise.resolve(); activeOwners = null; flushing = false; lastSyncAt = null; listeners.clear(); sentListeners.clear(); },
    unloadForTests: () => { ops = []; loaded = false; loading = null; },
  };
}
export type OfflineQueue<P extends string = string> = ReturnType<typeof createOfflineQueue<P>>;
