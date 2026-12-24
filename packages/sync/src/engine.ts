import {
  CONFLICT_SCHEMA, MAX_OP_AGE_MS, effectiveResolutions, localConflict, parseConflictEnvelope,
  type ConflictEnvelope, type Resolution, type SyncMethod, type SyncRequest, type SyncResponse,
} from "./contract";
import type {
  AttentionItem, DecideRetry, DrainOptions, DrainReason, DrainSummary, NetworkConditionPort, StopReason, SyncEvent, SyncLane, SyncOpView, SyncState, SyncStatus,
  SyncTransport, TimerPort, TriggerPort, Unsubscribe,
} from "./types";

/** Same list as `ONLINE_ONLY_CATEGORIES` of `@kiorly/offline` (a fitness test fails if they ever differ). Class E never reaches the transport. */
export const ONLINE_ONLY_CATEGORIES: readonly string[] = Object.freeze([
  "payment", "dispensing", "prescription_sign", "prescription_send", "clinical_order", "identity_change", "result_approval", "result_release",
]);
const QUEUE_CLASSES = ["B", "C", "D"];
const MIN_BACKOFF_MS = 250;
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

export type SyncErrorCode = "SYNC_PERSON_REQUIRED" | "SYNC_NOT_PARKED" | "SYNC_RESOLUTION_NOT_ALLOWED" | "SYNC_LANE_UNKNOWN";
/** Typed refusal of the engine's own API. `message` is the stable code and never carries record content. */
export class SyncError extends Error {
  readonly code: SyncErrorCode;
  constructor(code: SyncErrorCode) { super(code); this.name = "SyncError"; this.code = code; }
}

/** What the engine throws inside the queue's `send`. The queue reads `isNetwork`, `isConflict` and `retryable` (its default classifier). `message` is a code only. */
class SyncSignal extends Error {
  readonly isNetwork: boolean; readonly isConflict: boolean; readonly retryable: boolean; readonly code: string; readonly details: unknown;
  constructor(kind: "network" | "conflict" | "retry" | "reject", code: string, details?: unknown) {
    super(code); this.name = "SyncSignal"; this.code = code; this.details = details;
    this.isNetwork = kind === "network"; this.isConflict = kind === "conflict"; this.retryable = kind === "retry";
  }
}

export interface SyncEngineConfig {
  /** One lane per queue. Lanes drain in parallel (bounded); the owners of one lane drain one after the other; the ops of one owner replay oldest first. */
  readonly lanes: readonly SyncLane[];
  /** Who is signed in. Only these owners replay: a different staff member never replays someone else's queue. */
  readonly owners: () => readonly string[];
  readonly transport: SyncTransport;
  /** A `@kiorly/network-adaptation` controller (or anything with its `snapshot`/`subscribe`): connection class, concurrency budget, retry policy. */
  readonly network: NetworkConditionPort;
  /** `decideRetry` of `@kiorly/network-adaptation`. */
  readonly decideRetry: DecideRetry;
  readonly timer?: TimerPort;
  readonly triggers?: readonly TriggerPort[];
  /** Kill switch `kuxf.sync`. false: no replay at all, nothing is discarded; the app keeps calling the queue's own flush (the pre-adoption path). Default ON. */
  readonly isEnabled?: () => boolean;
  readonly now?: () => number;
  readonly random?: () => number;
  /** Upper bound of lanes draining at once (also capped by the network budget). Default 2. */
  readonly maxConcurrentLanes?: number;
  /** Older operations are parked for a person instead of replayed (idempotency records do not live forever). Default MAX_OP_AGE_MS. */
  readonly maxOpAgeMs?: number;
  /** Consecutive retryable failures after which the drain stops and backs off. Default 3. */
  readonly breakerThreshold?: number;
  readonly enqueueDebounceMs?: number;
  readonly onEvent?: (e: SyncEvent) => void;
}

export interface ResolveOptions {
  /** Must be the literal `true`: a person decided, in a screen, after seeing both versions. The engine never calls this itself. */
  readonly confirmedByPerson: true;
  readonly confirmClinical?: boolean;
}

export interface SyncEngine {
  /** Replays pending operations. Calls while a drain runs join it (single flight). Never throws. */
  drain(opts?: DrainOptions): Promise<DrainSummary>;
  status(): SyncStatus;
  subscribe(listener: (s: SyncStatus) => void): Unsubscribe;
  onEvent(listener: (e: SyncEvent) => void): Unsubscribe;
  /** Operations waiting for a person (parked conflicts and failed operations). */
  attention(): readonly AttentionItem[];
  /** The only way out of a parked operation, and always a person's decision. */
  resolve(laneId: string, opId: string, action: Resolution, o: ResolveOptions): Promise<boolean>;
  /** Subscribes to network changes, queue changes and extra triggers. Returns stop. Lazy: nothing is subscribed before this. */
  start(): Unsubscribe;
  dispose(): void;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const defaultTimer: TimerPort = { setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: (h) => globalThis.clearTimeout(h as never) };

interface Ctx {
  readonly deadlineAt: number | null;
  readonly shouldStop?: () => boolean;
  stop: StopReason | null;
  consecutiveRetryable: number;
  nextDelayMs: number | null;
  retried: number;
  sent: number; conflicts: number; failed: number; refused: number;
  error: string | null;
}

async function mapLimit<T>(items: readonly T[], limit: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  const worker = async () => { while (i < items.length) { const t = items[i++]; await fn(t); } };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
}

export function createSyncEngine(cfg: SyncEngineConfig): SyncEngine {
  const timer = cfg.timer ?? defaultTimer;
  const now = cfg.now ?? (() => Date.now());
  const maxAge = cfg.maxOpAgeMs ?? MAX_OP_AGE_MS;
  const breaker = Math.max(1, cfg.breakerThreshold ?? 3);
  const debounce = cfg.enqueueDebounceMs ?? 250;
  const enabled = () => { try { return cfg.isEnabled ? cfg.isEnabled() !== false : true; } catch { return true; } };

  const statusListeners = new Set<(s: SyncStatus) => void>();
  const eventListeners = new Set<(e: SyncEvent) => void>();
  let state: SyncState = "idle";
  let lastDrainAt: string | null = null;
  let nextAttemptAt: string | null = null;
  let lastStatusJson = "";
  let running: Promise<DrainSummary> | null = null;
  let rerun = false;
  let backoffHandle: unknown = null;
  let enqueueHandle: unknown = null;
  let streak = 0;
  let disposed = false;
  let stopStart: Unsubscribe | null = null;
  const lastPending = new Map<string, number>();

  const emit = (e: SyncEvent) => {
    try { cfg.onEvent?.(e); } catch { /* an observer never breaks a drain */ }
    for (const l of [...eventListeners]) { try { l(e); } catch { /* same */ } }
  };
  const activeOwners = () => { try { return new Set(cfg.owners()); } catch { return new Set<string>(); } };

  function counts() {
    const active = activeOwners(); let pending = 0, failed = 0, conflicts = 0;
    for (const lane of cfg.lanes) for (const op of lane.queue.getQueue()) {
      if (!active.has(op.owner)) continue;
      if (op.status === "pending") pending++; else if (op.status === "failed") failed++; else if (op.status === "conflict") conflicts++;
    }
    return { pending, failed, conflicts };
  }
  const status = (): SyncStatus => ({ state, ...counts(), lastDrainAt, nextAttemptAt });
  function publish() {
    const s = status(); const json = JSON.stringify(s);
    if (json === lastStatusJson) return; lastStatusJson = json;
    for (const l of [...statusListeners]) { try { l(s); } catch { /* same */ } }
  }
  const setState = (s: SyncState) => { state = s; publish(); };

  const clearBackoff = () => { if (backoffHandle !== null) { timer.clearTimeout(backoffHandle); backoffHandle = null; } nextAttemptAt = null; };
  function scheduleBackoff(delayMs: number) {
    clearBackoff();
    const d = Math.max(MIN_BACKOFF_MS, Math.floor(delayMs));
    nextAttemptAt = new Date(now() + d).toISOString();
    emit({ type: "backoff_scheduled", delayMs: d });
    backoffHandle = timer.setTimeout(() => { backoffHandle = null; nextAttemptAt = null; void drain({ reason: "backoff" }); }, d);
  }

  /* ---- one operation ----------------------------------------------------------------------------------------------------------- */

  function refusalOf(op: SyncOpView): string | null {
    if (!op.opClass || !QUEUE_CLASSES.includes(op.opClass)) return "OFFLINE_CLASS_E_REFUSED";
    if (op.category && ONLINE_ONLY_CATEGORIES.includes(op.category)) return "OFFLINE_CLASS_E_REFUSED";
    if (!WRITE_METHODS.includes(String(op.method).toUpperCase())) return "OFFLINE_NOT_A_WRITE";
    if (typeof op.idempotencyKey !== "string" || op.idempotencyKey.length < 16) return "SYNC_IDEMPOTENCY_KEY_MISSING";
    return null;
  }

  const normaliseResponse = (r: unknown): SyncResponse => {
    if (isRec(r)) switch (r.status) {
      case "applied": return { status: "applied", revision: typeof r.revision === "string" ? r.revision : null, replayed: r.replayed === true };
      case "conflict": return { status: "conflict", envelope: r.envelope };
      case "rejected": return { status: "rejected", code: typeof r.code === "string" ? r.code.slice(0, 64) : "REJECTED", httpStatus: typeof r.httpStatus === "number" ? r.httpStatus : undefined };
      case "retry": return { status: "retry", code: typeof r.code === "string" ? r.code.slice(0, 64) : "RETRY", httpStatus: typeof r.httpStatus === "number" ? r.httpStatus : undefined, retryAfterMs: typeof r.retryAfterMs === "number" ? r.retryAfterMs : null };
      case "auth": return { status: "auth" };
      case "offline": return { status: "offline" };
    }
    return { status: "retry", code: "TRANSPORT_ERROR", retryAfterMs: null };
  };

  const makeSend = (ctx: Ctx) => async (op: SyncOpView): Promise<unknown> => {
    if (!ctx.stop) {
      if (ctx.deadlineAt !== null && now() >= ctx.deadlineAt) ctx.stop = "deadline";
      else { try { if (ctx.shouldStop?.()) ctx.stop = "stopped"; } catch { ctx.stop = "stopped"; } }
    }
    if (ctx.stop) throw new SyncSignal("network", "SYNC_STOPPED"); // the queue reads this as "stop here": the op stays pending, attempts untouched

    const refusal = refusalOf(op);
    if (refusal) { emit({ type: "op_refused", opId: op.id, code: refusal }); ctx.refused++; throw new SyncSignal("reject", refusal); }

    const created = Date.parse(op.createdAt);
    if (!Number.isFinite(created) || now() - created > maxAge) {
      emit({ type: "op_conflict", opId: op.id, code: "OP_STALE" });
      throw new SyncSignal("conflict", "OP_STALE", localConflict("OP_STALE", op.precondition?.base ?? null));
    }

    const req: SyncRequest = {
      opId: op.id, product: op.product, method: String(op.method).toUpperCase() as SyncMethod, path: op.path, body: op.body, idempotencyKey: op.idempotencyKey,
      baseRevision: op.precondition?.base ?? null, attempt: op.attempts + 1, opClass: op.opClass as "B" | "C" | "D", ...(op.kind ? { kind: op.kind } : {}),
    };
    emit({ type: "op_attempt", opId: op.id, kind: op.kind, attempt: req.attempt });

    let res: SyncResponse;
    try { res = normaliseResponse(await cfg.transport.send(req)); }
    catch (e) {
      const isNet = isRec(e) && e.isNetwork === true;
      res = isNet ? { status: "offline" } : { status: "retry", code: "TRANSPORT_ERROR", retryAfterMs: null };
    }

    switch (res.status) {
      case "applied":
        ctx.consecutiveRetryable = 0;
        emit({ type: "op_sent", opId: op.id, kind: op.kind, replayed: res.replayed === true });
        return {};
      case "conflict": {
        const env = parseConflictEnvelope(res.envelope);
        emit({ type: "op_conflict", opId: op.id, code: env.code });
        throw new SyncSignal("conflict", env.code, env); // parked: nothing ever retries or overwrites it
      }
      case "rejected":
        emit({ type: "op_failed", opId: op.id, code: res.code });
        throw new SyncSignal("reject", res.code);
      case "auth":
        ctx.stop = "auth"; throw new SyncSignal("network", "SYNC_AUTH_REQUIRED");
      case "offline":
        ctx.stop = "offline"; throw new SyncSignal("network", "SYNC_OFFLINE");
      case "retry": {
        const net = cfg.network.snapshot();
        const d = cfg.decideRetry({
          attempt: op.attempts + 1, connection: net.connection, idempotent: true, policy: net.budget.retry, random: cfg.random,
          failure: { httpStatus: res.httpStatus, retryAfterMs: res.retryAfterMs ?? null, sent: true },
        });
        if (d.action === "WAIT_FOR_NETWORK") { ctx.stop = "offline"; throw new SyncSignal("network", "SYNC_OFFLINE"); }
        if (d.action === "GIVE_UP") {
          const code = d.reason === "ATTEMPTS_EXHAUSTED" ? "SYNC_RETRY_EXHAUSTED" : (res.code ?? "REJECTED");
          emit({ type: "op_failed", opId: op.id, code });
          throw new SyncSignal("reject", code);
        }
        ctx.retried++; ctx.nextDelayMs = Math.max(ctx.nextDelayMs ?? 0, d.delayMs);
        if (++ctx.consecutiveRetryable >= breaker) ctx.stop = "circuit";
        emit({ type: "op_retry", opId: op.id, delayMs: d.delayMs });
        throw new SyncSignal("retry", res.code ?? "RETRY");
      }
    }
  };

  /* ---- one drain --------------------------------------------------------------------------------------------------------------- */

  async function drainLane(lane: SyncLane, ctx: Ctx): Promise<void> {
    const active = activeOwners();
    let ops: readonly SyncOpView[];
    try { ops = await lane.queue.loadQueue(); } catch { ctx.error = "SYNC_QUEUE_UNAVAILABLE"; return; }
    const owners: string[] = [];
    for (const o of ops) if (o.status === "pending" && active.has(o.owner) && !owners.includes(o.owner)) owners.push(o.owner);
    for (const owner of owners) {
      if (ctx.stop) return;
      try {
        const r = await lane.queue.flush({ owner, send: makeSend(ctx), read: cfg.transport.read ? (p, path) => cfg.transport.read!(p, path) : undefined });
        ctx.sent += r.sent; ctx.conflicts += r.conflicts; ctx.failed += r.failed;
      } catch { ctx.error = "SYNC_FLUSH_FAILED"; return; } // for example the encrypted store could not be written: ops stay as stored and replay with the same keys
    }
  }

  async function run(opts: DrainOptions): Promise<DrainSummary> {
    const reason: DrainReason = opts.reason ?? "manual";
    const empty = (st: SyncState, stoppedBy: StopReason | null): DrainSummary => ({ reason, state: st, sent: 0, conflicts: 0, failed: 0, refused: 0, retried: 0, stoppedBy });
    if (!enabled()) { clearBackoff(); setState("disabled"); emit({ type: "stopped", reason: "disabled" }); return empty("disabled", "disabled"); }
    const net = cfg.network.snapshot();
    if (net.connection === "OFFLINE" || net.budget.transfersAllowed === false) { setState("waiting_for_network"); emit({ type: "stopped", reason: "offline" }); return empty("waiting_for_network", "offline"); }

    clearBackoff();
    setState("draining"); emit({ type: "drain_started", reason });
    const ctx: Ctx = {
      deadlineAt: opts.deadlineMs != null ? now() + Math.max(0, opts.deadlineMs) : null, shouldStop: opts.shouldStop, stop: null,
      consecutiveRetryable: 0, nextDelayMs: null, retried: 0, sent: 0, conflicts: 0, failed: 0, refused: 0, error: null,
    };
    const limit = Math.max(1, Math.min(cfg.maxConcurrentLanes ?? 2, net.budget.maxConcurrentTransfers || 1));
    await mapLimit(cfg.lanes, limit, (lane) => drainLane(lane, ctx));

    lastDrainAt = new Date(now()).toISOString();
    let st: SyncState = "idle";
    if (ctx.error) {
      st = "error"; emit({ type: "drain_error", code: ctx.error });
      const d = cfg.decideRetry({ attempt: ++streak, connection: cfg.network.snapshot().connection, idempotent: true, policy: net.budget.retry, random: cfg.random, failure: { retryable: true, sent: false } });
      if (d.action === "RETRY") scheduleBackoff(d.delayMs);
    } else if (ctx.stop === "auth") st = "needs_sign_in";
    else if (ctx.stop === "offline") {
      st = "waiting_for_network";
      const snap = cfg.network.snapshot();
      if (snap.connection !== "OFFLINE") { // the radio says online but the request never arrived (captive portal, flaky link): probe again later
        const d = cfg.decideRetry({ attempt: ++streak, connection: snap.connection, idempotent: true, policy: snap.budget.retry, random: cfg.random, failure: { retryable: true, sent: false } });
        if (d.action === "RETRY") { scheduleBackoff(d.delayMs); st = "backing_off"; }
      }
    } else if (ctx.nextDelayMs !== null) { st = "backing_off"; streak = 0; scheduleBackoff(ctx.nextDelayMs); }
    else streak = 0;
    if (ctx.stop) emit({ type: "stopped", reason: ctx.stop });
    emit({ type: "drain_finished", sent: ctx.sent, conflicts: ctx.conflicts, failed: ctx.failed, refused: ctx.refused });
    setState(st);
    return { reason, state: st, sent: ctx.sent, conflicts: ctx.conflicts, failed: ctx.failed, refused: ctx.refused, retried: ctx.retried, stoppedBy: ctx.stop };
  }

  function drain(opts: DrainOptions = {}): Promise<DrainSummary> {
    if (disposed) return Promise.resolve({ reason: opts.reason ?? "manual", state, sent: 0, conflicts: 0, failed: 0, refused: 0, retried: 0, stoppedBy: "stopped" });
    if (running) { if (opts.deadlineMs === undefined) rerun = true; return running; }
    running = run(opts)
      .catch((): DrainSummary => { setState("error"); return { reason: opts.reason ?? "manual", state: "error", sent: 0, conflicts: 0, failed: 0, refused: 0, retried: 0, stoppedBy: null }; })
      .finally(() => {
        running = null;
        const again = rerun && !disposed && state === "idle"; // never straight after a backoff, a sign-in stop or a network stop
        rerun = false;
        if (again) void drain({ reason: "rerun" });
      });
    return running;
  }

  /* ---- people ------------------------------------------------------------------------------------------------------------------ */

  function envelopeOf(op: SyncOpView): ConflictEnvelope {
    const ss = op.serverState;
    if (isRec(ss) && ss.schema === CONFLICT_SCHEMA) return parseConflictEnvelope(ss);
    if (op.error === "SERVER_CHANGED") { // parked by the queue's own base-revision check (GET before send): `serverState` is the server copy
      const field = op.precondition?.field ?? "updatedAt";
      const cur = isRec(ss) ? ss[field] : undefined;
      return { schema: CONFLICT_SCHEMA, code: "REVISION_MISMATCH", baseRevision: op.precondition?.base ?? null, serverRevision: cur != null ? String(cur) : null, ...(ss !== undefined ? { serverState: ss } : {}) };
    }
    if (op.error === "OP_STALE") return localConflict("OP_STALE", op.precondition?.base ?? null);
    return parseConflictEnvelope(ss);
  }

  function attention(): readonly AttentionItem[] {
    const active = activeOwners(); const out: AttentionItem[] = [];
    for (const lane of cfg.lanes) for (const op of lane.queue.getQueue()) {
      if (!active.has(op.owner) || op.status === "pending") continue;
      const base = { laneId: lane.id, opId: op.id, product: op.product, ...(op.kind ? { opKind: op.kind } : {}), clinical: op.clinical === true, createdAt: op.createdAt };
      if (op.status === "conflict") { const env = envelopeOf(op); out.push({ ...base, kind: "conflict", code: env.code, envelope: env, resolutions: effectiveResolutions(env, op) }); }
      else out.push({ ...base, kind: "failed", code: op.error ?? "ERROR", envelope: null, resolutions: op.error === "OFFLINE_CLASS_E_REFUSED" ? ["discard"] : ["retry", "discard"] });
    }
    return out;
  }

  async function resolve(laneId: string, opId: string, action: Resolution, o: ResolveOptions): Promise<boolean> {
    if (!o || o.confirmedByPerson !== true) throw new SyncError("SYNC_PERSON_REQUIRED");
    const lane = cfg.lanes.find((l) => l.id === laneId);
    if (!lane) throw new SyncError("SYNC_LANE_UNKNOWN");
    const item = attention().find((i) => i.laneId === laneId && i.opId === opId);
    if (!item) throw new SyncError("SYNC_NOT_PARKED");
    if (!item.resolutions.includes(action)) throw new SyncError("SYNC_RESOLUTION_NOT_ALLOWED");
    const ok = await lane.queue.resolve(opId, action, { confirmClinical: o.confirmClinical });
    publish();
    if (ok && action !== "discard") void drain({ reason: "resolved" });
    return ok;
  }

  /* ---- triggers ---------------------------------------------------------------------------------------------------------------- */

  function start(): Unsubscribe {
    if (stopStart || disposed) return stopStart ?? (() => {});
    const unsubs: Unsubscribe[] = [];
    unsubs.push(cfg.network.subscribe((s) => { if (s.connection !== "OFFLINE") void drain({ reason: "network" }); else if (!running) setState(enabled() ? "waiting_for_network" : "disabled"); }));
    for (const t of cfg.triggers ?? []) unsubs.push(t.subscribe(() => { void drain({ reason: "foreground" }); }));
    for (const lane of cfg.lanes) {
      lastPending.set(lane.id, lane.queue.getQueue().filter((o) => o.status === "pending").length);
      const u = lane.queue.subscribe?.(() => {
        const n = lane.queue.getQueue().filter((o) => o.status === "pending").length;
        const before = lastPending.get(lane.id) ?? 0; lastPending.set(lane.id, n);
        publish();
        if (n > before && !disposed) { // a new or resolved op: drain soon (a burst of enqueues becomes one drain)
          if (enqueueHandle !== null) timer.clearTimeout(enqueueHandle);
          enqueueHandle = timer.setTimeout(() => { enqueueHandle = null; void drain({ reason: "enqueue" }); }, debounce);
        }
      });
      if (u) unsubs.push(u);
    }
    stopStart = () => { for (const u of unsubs.splice(0)) { try { u(); } catch { /* ignore */ } } if (enqueueHandle !== null) { timer.clearTimeout(enqueueHandle); enqueueHandle = null; } stopStart = null; };
    return stopStart;
  }

  return {
    drain, status, attention, resolve, start,
    subscribe(l) { statusListeners.add(l); return () => { statusListeners.delete(l); }; },
    onEvent(l) { eventListeners.add(l); return () => { eventListeners.delete(l); }; },
    dispose() { disposed = true; clearBackoff(); stopStart?.(); statusListeners.clear(); eventListeners.clear(); },
  };
}
