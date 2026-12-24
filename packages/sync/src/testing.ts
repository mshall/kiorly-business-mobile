/**
 * Fakes for tests and fixtures only: a server that follows the revision and idempotency contract, a transport with injectable faults
 * (including a crash in the middle of a request), a network condition port, a manual timer and a background-task port.
 * Nothing here talks to a network or a device. Synthetic data only.
 */
import { CONFLICT_SCHEMA, type ConflictEnvelope, type SyncRequest, type SyncResponse } from "./contract";
import type { BackgroundResult, BackgroundRunContext, BackgroundTaskPort, BackgroundTaskSpec } from "./background";
import type { BackoffPolicyLike, NetworkConditionPort, NetworkSnapshotLike, TimerPort, TriggerPort, Unsubscribe } from "./types";

/* ---- server -------------------------------------------------------------------------------------------------------------------- */

export interface FakeServer {
  /** The server's own application log: one entry per write that was really applied (never for a replay). */
  readonly applied: { key: string; path: string; body: unknown; baseRevision: string | null; revision: string }[];
  /** Every request that reached the server, replays included. */
  readonly received: SyncRequest[];
  handle(req: SyncRequest): SyncResponse;
  revisionOf(path: string): string;
  /** Another user changed the record. */
  bump(path: string): void;
  finalise(path: string): void;
  copyOf(path: string): Record<string, unknown>;
}

export function createFakeServer(): FakeServer {
  const rev = new Map<string, number>();
  const final = new Set<string>();
  const byKey = new Map<string, SyncResponse>();
  const applied: FakeServer["applied"] = [];
  const received: SyncRequest[] = [];
  const cur = (p: string) => rev.get(p) ?? 0;
  const env = (code: ConflictEnvelope["code"], req: SyncRequest): ConflictEnvelope => ({ schema: CONFLICT_SCHEMA, code, resource: { type: "record", id: req.path }, baseRevision: req.baseRevision, serverRevision: `r${cur(req.path)}`, serverState: { updatedAt: `r${cur(req.path)}` } });
  return {
    applied, received,
    handle(req) {
      received.push(req);
      const prior = byKey.get(req.idempotencyKey);
      if (prior && prior.status === "applied") return { ...prior, replayed: true }; // the stored result, never a second write
      if (final.has(req.path)) return { status: "conflict", envelope: env("ALREADY_FINAL", req) };
      if (req.baseRevision != null && req.baseRevision !== `r${cur(req.path)}`) return { status: "conflict", envelope: env("REVISION_MISMATCH", req) };
      rev.set(req.path, cur(req.path) + 1);
      const res: SyncResponse = { status: "applied", revision: `r${cur(req.path)}`, replayed: false };
      byKey.set(req.idempotencyKey, res);
      applied.push({ key: req.idempotencyKey, path: req.path, body: req.body, baseRevision: req.baseRevision, revision: `r${cur(req.path)}` });
      return res;
    },
    revisionOf: (p) => `r${cur(p)}`,
    bump: (p) => { rev.set(p, cur(p) + 1); },
    finalise: (p) => { final.add(p); },
    copyOf: (p) => ({ updatedAt: `r${cur(p)}` }),
  };
}

/* ---- transport ----------------------------------------------------------------------------------------------------------------- */

/** What can go wrong around one request. `hang_*` simulate the process dying: the promise never settles and the test abandons the engine. */
export type Fault = "offline" | "lose_response" | "hang_before" | "hang_after" | { respond: SyncResponse };

export interface FakeTransport {
  send(req: SyncRequest): Promise<SyncResponse>;
  read(product: string, path: string): Promise<Record<string, unknown>>;
  readonly log: SyncRequest[];
  readonly inFlight: () => number;
  readonly maxInFlight: () => number;
}

export function createFakeTransport(server: FakeServer, o: { fault?: (req: SyncRequest, n: number) => Fault | undefined; beforeSend?: (req: SyncRequest) => Promise<void> } = {}): FakeTransport {
  const log: SyncRequest[] = []; let inFlight = 0, max = 0;
  return {
    log, inFlight: () => inFlight, maxInFlight: () => max,
    async read(_p, path) { return server.copyOf(path); },
    async send(req) {
      log.push(req); inFlight++; max = Math.max(max, inFlight);
      try {
        await o.beforeSend?.(req);
        const f = o.fault?.(req, log.length);
        if (f === "offline") throw Object.assign(new Error("net"), { isNetwork: true });
        if (f === "hang_before") return await new Promise<SyncResponse>(() => {});
        if (f && typeof f === "object") return f.respond;
        const res = server.handle(req);
        if (f === "hang_after") return await new Promise<SyncResponse>(() => {});
        if (f === "lose_response") throw Object.assign(new Error("net"), { isNetwork: true });
        return res;
      } finally { inFlight--; }
    },
  };
}

/* ---- network ------------------------------------------------------------------------------------------------------------------- */

export const TEST_BACKOFF: BackoffPolicyLike = Object.freeze({ baseMs: 500, maxMs: 30_000, factor: 2, jitter: "NONE", maxAttempts: 4 });

export interface FakeNetwork extends NetworkConditionPort {
  set(connection: string, budget?: Partial<NetworkSnapshotLike["budget"]>): void;
}
export function createFakeNetwork(connection = "FAST", budget: Partial<NetworkSnapshotLike["budget"]> = {}): FakeNetwork {
  let snap: NetworkSnapshotLike = { connection, budget: { transfersAllowed: connection !== "OFFLINE", maxConcurrentTransfers: 4, retry: TEST_BACKOFF, ...budget } };
  const ls = new Set<(s: NetworkSnapshotLike) => void>();
  return {
    snapshot: () => snap,
    subscribe(l) { ls.add(l); return () => { ls.delete(l); }; },
    set(c, b = {}) { snap = { connection: c, budget: { transfersAllowed: c !== "OFFLINE", maxConcurrentTransfers: 4, retry: TEST_BACKOFF, ...b } }; for (const l of [...ls]) l(snap); },
  };
}

/* ---- timer and triggers ---------------------------------------------------------------------------------------------------------- */

export interface ManualTimer extends TimerPort {
  /** Moves time forward and runs the timers that are due, in order. Returns after the callbacks were started (await your engine afterwards). */
  advance(ms: number): void;
  readonly pendingDelays: () => number[];
  readonly nowMs: () => number;
}
export function createManualTimer(start = 1_800_000_000_000): ManualTimer {
  let t = start; let id = 0; const q = new Map<number, { at: number; fn: () => void }>();
  return {
    nowMs: () => t,
    setTimeout(fn, ms) { const h = ++id; q.set(h, { at: t + ms, fn }); return h; },
    clearTimeout(h) { q.delete(h as number); },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...q.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        q.delete(due[0]); t = Math.max(t, due[1].at); due[1].fn();
      }
      t = end;
    },
    pendingDelays: () => [...q.values()].map((v) => v.at - t),
  };
}

export function createManualTrigger(): TriggerPort & { fire(): void } {
  const ls = new Set<() => void>();
  return { subscribe(l): Unsubscribe { ls.add(l); return () => { ls.delete(l); }; }, fire() { for (const l of [...ls]) l(); } };
}

/* ---- background ---------------------------------------------------------------------------------------------------------------- */

export interface FakeBackgroundPort extends BackgroundTaskPort {
  readonly registered: () => BackgroundTaskSpec[];
  /** Plays the OS waking the task. */
  run(taskId: string, ctx?: Partial<BackgroundRunContext> & { expireAfterCalls?: number }): Promise<BackgroundResult>;
  failNextRegister(): void;
}
export function createFakeBackgroundPort(capability: "NONE" | "BEST_EFFORT" = "BEST_EFFORT"): FakeBackgroundPort {
  const tasks = new Map<string, { spec: BackgroundTaskSpec; handler: (c: BackgroundRunContext) => Promise<BackgroundResult> }>();
  let failRegister = false;
  return {
    capability,
    registered: () => [...tasks.values()].map((t) => t.spec),
    failNextRegister() { failRegister = true; },
    async register(spec, handler) { if (failRegister) { failRegister = false; throw new Error("os"); } tasks.set(spec.id, { spec, handler }); },
    async unregister(id) { tasks.delete(id); },
    async run(id, c = {}) {
      const t = tasks.get(id); if (!t) throw new Error("not registered");
      let calls = 0;
      return t.handler({ budgetMs: c.budgetMs ?? 25_000, expired: () => (c.expireAfterCalls !== undefined ? ++calls > c.expireAfterCalls : false) });
    },
  };
}
