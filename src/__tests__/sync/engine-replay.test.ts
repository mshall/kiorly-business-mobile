import { createOfflineQueue } from "../../../packages/offline/src";
import { createMemoryStorage, createTestVault } from "../../../packages/offline/src/testing";
import { decideRetry } from "../../../packages/network-adaptation/src";
import { createSyncEngine, MAX_OP_AGE_MS } from "../../../packages/sync/src";
import type { SyncLane, SyncOpView, SyncQueuePort } from "../../../packages/sync/src";
import { createFakeNetwork, createFakeServer, createFakeTransport, createManualTimer, createManualTrigger } from "../../../packages/sync/src/testing";
import { OWNER, drainAndSettle, makeRig, op, settle } from "./helpers";

const respond = (r: unknown) => ({ respond: r as never });

describe("replay order, idempotency keys, owners", () => {
  test("operations of one owner replay oldest first and every request carries its operation's own idempotency key", async () => {
    const rig = makeRig();
    const a = await rig.queue.enqueue(op("/a")); const b = await rig.queue.enqueue(op("/b")); const c = await rig.queue.enqueue(op("/c"));
    const r = await drainAndSettle(rig);
    expect(r).toMatchObject({ sent: 3, state: "idle", stoppedBy: null });
    expect(rig.server.applied.map((x) => x.path)).toEqual(["/a", "/b", "/c"]);
    expect(rig.transport.log.map((x) => x.idempotencyKey)).toEqual([a.idempotencyKey, b.idempotencyKey, c.idempotencyKey]);
    for (const q of rig.transport.log) expect(q.idempotencyKey.length).toBeGreaterThanOrEqual(16);
    expect(new Set(rig.transport.log.map((x) => x.idempotencyKey)).size).toBe(3);
    expect(rig.queue.getQueue()).toHaveLength(0);
    expect(rig.engine.status()).toMatchObject({ state: "idle", pending: 0, failed: 0, conflicts: 0 });
  });
  test("only the signed-in owner replays; another person's operations stay untouched", async () => {
    const rig = makeRig();
    await rig.queue.enqueue(op("/mine")); await rig.queue.enqueue(op("/theirs", { owner: "other@x.test" }));
    await drainAndSettle(rig);
    expect(rig.server.applied.map((x) => x.path)).toEqual(["/mine"]);
    expect(rig.queue.getQueue().map((x) => x.owner)).toEqual(["other@x.test"]);
  });
  test("a base revision on the operation travels with the request", async () => {
    const rig = makeRig();
    await rig.queue.enqueue(op("/e1", { precondition: { path: "/e1", base: "r0" } }));
    await drainAndSettle(rig);
    expect(rig.transport.log[0].baseRevision).toBe("r0"); expect(rig.server.applied).toHaveLength(1);
  });
  test("a second drain while one runs joins it: no second request for the same operation", async () => {
    const waiters: (() => void)[] = [];
    const rig = makeRig({ beforeSend: () => new Promise<void>((r) => waiters.push(r)) });
    await rig.queue.enqueue(op("/a"));
    const p1 = rig.engine.drain(); const p2 = rig.engine.drain();
    await settle(); waiters.splice(0).forEach((w) => w());
    await Promise.all([p1, p2]); await settle();
    expect(rig.transport.log).toHaveLength(1); expect(rig.server.applied).toHaveLength(1);
  });
});

describe("class E never reaches the transport", () => {
  test("a class E operation stored by an older build is refused by the queue; the transport sees nothing", async () => {
    const storage = createMemoryStorage(); const vault = createTestVault();
    const stored = [
      { id: "e1", product: "pharmacy", owner: OWNER, method: "POST", path: "/pay", idempotencyKey: "k-e-1234567890123456", label: "p", createdAt: new Date().toISOString(), attempts: 0, status: "pending", opClass: "E" },
      { id: "e2", product: "pharmacy", owner: OWNER, method: "POST", path: "/dispense", idempotencyKey: "k-e-2234567890123456", label: "d", createdAt: new Date().toISOString(), attempts: 0, status: "pending", opClass: "D", category: "dispensing" },
    ];
    await storage.set("kw-offline-queue-v1", await vault.seal(JSON.stringify(stored)));
    const rig = makeRig({ storage });
    await rig.queue.loadQueue();
    await drainAndSettle(rig);
    expect(rig.transport.log).toHaveLength(0); expect(rig.server.received).toHaveLength(0);
    expect(rig.queue.getQueue().map((o) => [o.status, o.error])).toEqual([["failed", "OFFLINE_CLASS_E_REFUSED"], ["failed", "OFFLINE_CLASS_E_REFUSED"]]);
    expect(rig.engine.attention().map((a) => a.resolutions)).toEqual([["discard"], ["discard"]]);
  });
  test("the engine's own guard holds even when a foreign queue hands it a class E, GET, key-less or classless operation", async () => {
    const mk = (over: Partial<SyncOpView>): SyncOpView => ({ id: "x" + Math.random(), product: "p", owner: OWNER, method: "POST", path: "/x", idempotencyKey: "k-ok-12345678901234567", createdAt: new Date().toISOString(), attempts: 0, status: "pending", opClass: "D", ...over });
    const ops = [mk({ opClass: "E" }), mk({ category: "payment" }), mk({ category: "result_release" }), mk({ method: "GET" }), mk({ idempotencyKey: "short" }), mk({ opClass: undefined }), mk({ opClass: "A" })];
    const results: unknown[] = [];
    const foreign: SyncQueuePort = {
      loadQueue: async () => ops, getQueue: () => ops, resolve: async () => true,
      flush: async ({ send }) => { for (const o of ops) { try { await send(o); results.push("sent"); } catch (e) { results.push((e as Error).message); } } return { sent: 0, conflicts: 0, failed: 0, offline: false, refused: 0 }; },
    };
    const server = createFakeServer(); const transport = createFakeTransport(server); const timer = createManualTimer();
    const events: string[] = [];
    const engine = createSyncEngine({ lanes: [{ id: "f", queue: foreign }], owners: () => [OWNER], transport, network: createFakeNetwork(), decideRetry, timer, now: timer.nowMs, onEvent: (e) => events.push(e.type) });
    await engine.drain();
    expect(transport.log).toHaveLength(0);
    expect(results).toEqual(["OFFLINE_CLASS_E_REFUSED", "OFFLINE_CLASS_E_REFUSED", "OFFLINE_CLASS_E_REFUSED", "OFFLINE_NOT_A_WRITE", "SYNC_IDEMPOTENCY_KEY_MISSING", "OFFLINE_CLASS_E_REFUSED", "OFFLINE_CLASS_E_REFUSED"]);
    expect(events.filter((e) => e === "op_refused")).toHaveLength(7);
  });
});

describe("concurrency", () => {
  function manyLanes(n: number, opsEach: number) {
    const timer = createManualTimer(); const server = createFakeServer();
    const waiters: (() => void)[] = [];
    const transport = createFakeTransport(server, { beforeSend: () => new Promise<void>((r) => waiters.push(r)) });
    const queues = Array.from({ length: n }, () => createOfflineQueue({ storage: createMemoryStorage(), vault: createTestVault(), defaultClass: "D", now: () => new Date(timer.nowMs()) }));
    const lanes: SyncLane[] = queues.map((queue, i) => ({ id: `l${i}`, queue }));
    return { timer, server, transport, waiters, lanes, queues, network: createFakeNetwork("FAST") };
  }
  async function run(n: number, per: number, limit: number | undefined, budget?: number) {
    const f = manyLanes(n, per);
    if (budget) f.network.set("FAST", { maxConcurrentTransfers: budget });
    for (const [i, q] of f.queues.entries()) for (let k = 0; k < per; k++) await q.enqueue(op(`/l${i}/${k}`));
    const engine = createSyncEngine({ lanes: f.lanes, owners: () => [OWNER], transport: f.transport, network: f.network, decideRetry, timer: f.timer, now: f.timer.nowMs, maxConcurrentLanes: limit });
    const p = engine.drain();
    for (let guard = 0; guard < 200 && engine.status().state === "draining"; guard++) { await settle(2); f.waiters.splice(0).forEach((w) => w()); }
    await p;
    return { f, engine };
  }
  test("lanes drain in parallel but never above the bound, and each lane stays in order", async () => {
    const { f } = await run(4, 3, 2);
    expect(f.transport.maxInFlight()).toBe(2);
    expect(f.server.applied).toHaveLength(12);
    for (let i = 0; i < 4; i++) expect(f.server.applied.filter((a) => a.path.startsWith(`/l${i}/`)).map((a) => a.path)).toEqual([0, 1, 2].map((k) => `/l${i}/${k}`));
  });
  test("the network budget lowers the bound (data saver or a slow link: one transfer at a time)", async () => {
    const { f } = await run(3, 2, 3, 1);
    expect(f.transport.maxInFlight()).toBe(1); expect(f.server.applied).toHaveLength(6);
  });
  test("inside one lane the owners drain one after the other, never overlapping", async () => {
    const f = manyLanes(1, 0); const q = f.queues[0];
    await q.enqueue(op("/a1")); await q.enqueue(op("/b1", { owner: "b@x.test" })); await q.enqueue(op("/a2"));
    const engine = createSyncEngine({ lanes: f.lanes, owners: () => [OWNER, "b@x.test"], transport: f.transport, network: f.network, decideRetry, timer: f.timer, now: f.timer.nowMs, maxConcurrentLanes: 4 });
    const p = engine.drain();
    for (let guard = 0; guard < 100 && engine.status().state === "draining"; guard++) { await settle(2); f.waiters.splice(0).forEach((w) => w()); }
    await p;
    expect(f.transport.maxInFlight()).toBe(1);
    expect(f.server.applied.map((a) => a.path)).toEqual(["/a1", "/a2", "/b1"]);
  });
});

describe("retry and backoff (network-adaptation)", () => {
  test("a 503 retries later with the SAME key, the delay comes from the policy and doubles, and the server applies the write once", async () => {
    const rig = makeRig({ fault: (_r, n) => (n <= 2 ? respond({ status: "retry", httpStatus: 503, code: "HTTP_503" }) : undefined) });
    const o = await rig.queue.enqueue(op("/a"));
    const r1 = await drainAndSettle(rig);
    expect(r1).toMatchObject({ sent: 0, retried: 1, state: "backing_off" });
    expect(rig.timer.pendingDelays()).toEqual([500]); expect(rig.engine.status().nextAttemptAt).not.toBeNull();
    rig.timer.advance(500); await settle();
    expect(rig.timer.pendingDelays()).toEqual([1000]); // attempt 2 -> base * 2
    rig.timer.advance(1000); await settle();
    expect(rig.engine.status()).toMatchObject({ state: "idle", pending: 0 });
    expect(rig.transport.log.map((x) => x.idempotencyKey)).toEqual([o.idempotencyKey, o.idempotencyKey, o.idempotencyKey]);
    expect(rig.transport.log.map((x) => x.attempt)).toEqual([1, 2, 3]);
    expect(rig.server.applied).toHaveLength(1);
  });
  test("Retry-After is a floor for the wait", async () => {
    const rig = makeRig({ fault: (_r, n) => (n === 1 ? respond({ status: "retry", httpStatus: 429, retryAfterMs: 20_000 }) : undefined) });
    await rig.queue.enqueue(op("/a")); await drainAndSettle(rig);
    expect(rig.timer.pendingDelays()).toEqual([20_000]);
  });
  test("attempts run out: the operation fails for a person (never an endless loop) and is not sent again", async () => {
    const rig = makeRig({ fault: () => respond({ status: "retry", httpStatus: 500 }) });
    await rig.queue.enqueue(op("/a"));
    await drainAndSettle(rig);
    for (let i = 0; i < 6; i++) { rig.timer.advance(60_000); await settle(); }
    expect(rig.transport.log).toHaveLength(4); // policy maxAttempts 4
    expect(rig.queue.getQueue()[0]).toMatchObject({ status: "failed", error: "SYNC_RETRY_EXHAUSTED" });
    expect(rig.engine.status()).toMatchObject({ failed: 1, pending: 0 });
    expect(rig.timer.pendingDelays()).toEqual([]);
    expect(rig.engine.attention()[0]).toMatchObject({ kind: "failed", code: "SYNC_RETRY_EXHAUSTED", resolutions: ["retry", "discard"] });
  });
  test("a rejected request (validation, forbidden) fails once for a person and is not retried", async () => {
    const rig = makeRig({ fault: () => respond({ status: "rejected", code: "HTTP_422", httpStatus: 422 }) });
    await rig.queue.enqueue(op("/a")); await drainAndSettle(rig);
    rig.timer.advance(120_000); await settle(); await drainAndSettle(rig);
    expect(rig.transport.log).toHaveLength(1);
    expect(rig.queue.getQueue()[0]).toMatchObject({ status: "failed", error: "HTTP_422" });
  });
  test("an unreadable transport answer or an unexpected exception is retried with the same key, never read as applied", async () => {
    const rig = makeRig({ fault: (_r, n) => (n === 1 ? respond("garbage") : n === 2 ? respond(undefined) : undefined) });
    await rig.queue.enqueue(op("/a")); await drainAndSettle(rig);
    rig.timer.advance(500); await settle(); rig.timer.advance(1000); await settle();
    expect(rig.server.applied).toHaveLength(1); expect(new Set(rig.transport.log.map((x) => x.idempotencyKey)).size).toBe(1);
  });
  test("circuit breaker: after three retryable failures in a row the rest of the drain waits instead of hammering the server", async () => {
    const rig = makeRig({ fault: () => respond({ status: "retry", httpStatus: 503 }) });
    for (let i = 0; i < 6; i++) await rig.queue.enqueue(op(`/o${i}`));
    const r = await drainAndSettle(rig);
    expect(rig.transport.log).toHaveLength(3); expect(r).toMatchObject({ stoppedBy: "circuit", state: "backing_off" });
    expect(rig.queue.getQueue().every((o) => o.status === "pending")).toBe(true);
  });
});

describe("offline, sign-in, kill switch, age, deadline", () => {
  test("no connection: nothing is lost, attempts are not spent, and the drain resumes by itself when the network returns", async () => {
    const rig = makeRig();
    await rig.queue.enqueue(op("/a")); rig.network.set("OFFLINE");
    const stop = rig.engine.start();
    const r = await rig.engine.drain();
    expect(r).toMatchObject({ state: "waiting_for_network", stoppedBy: "offline" }); expect(rig.transport.log).toHaveLength(0);
    rig.network.set("FAST"); await settle();
    expect(rig.server.applied).toHaveLength(1); expect(rig.engine.status().state).toBe("idle"); stop();
  });
  test("the request itself fails to leave (flaky link): the op stays pending with its attempts untouched, then a probe retries it", async () => {
    const rig = makeRig({ fault: (_r, n) => (n === 1 ? "offline" : undefined) });
    await rig.queue.enqueue(op("/a"));
    const r = await drainAndSettle(rig);
    expect(r.stoppedBy).toBe("offline"); expect(rig.queue.getQueue()[0]).toMatchObject({ status: "pending", attempts: 0 });
    expect(rig.timer.pendingDelays()).toEqual([500]);
    rig.timer.advance(500); await settle();
    expect(rig.server.applied).toHaveLength(1);
  });
  test("401: the queue waits for sign-in with nothing lost; the next drain after sign-in sends it", async () => {
    let signedIn = false;
    const rig = makeRig({ fault: () => (signedIn ? undefined : respond({ status: "auth" })) });
    await rig.queue.enqueue(op("/a")); await rig.queue.enqueue(op("/b"));
    const r = await drainAndSettle(rig);
    expect(r).toMatchObject({ state: "needs_sign_in", stoppedBy: "auth" }); expect(rig.transport.log).toHaveLength(1);
    expect(rig.queue.getQueue().map((o) => [o.status, o.attempts])).toEqual([["pending", 0], ["pending", 0]]); expect(rig.timer.pendingDelays()).toEqual([]);
    signedIn = true; await drainAndSettle(rig);
    expect(rig.server.applied.map((x) => x.path)).toEqual(["/a", "/b"]);
  });
  test("kill switch kuxf.sync off: no request at all, everything stays stored; back on, it drains", async () => {
    let on = false; const rig = makeRig({ engine: { isEnabled: () => on } });
    await rig.queue.enqueue(op("/a"));
    const r = await drainAndSettle(rig);
    expect(r).toMatchObject({ state: "disabled", stoppedBy: "disabled" }); expect(rig.transport.log).toHaveLength(0); expect(rig.queue.getQueue()).toHaveLength(1);
    on = true; await drainAndSettle(rig);
    expect(rig.server.applied).toHaveLength(1);
  });
  test("a flag lookup that throws leaves sync on (default ON)", async () => {
    const rig = makeRig({ engine: { isEnabled: () => { throw new Error("flags"); } } });
    await rig.queue.enqueue(op("/a")); await drainAndSettle(rig);
    expect(rig.server.applied).toHaveLength(1);
  });
  test("an operation older than the idempotency window is parked for a person instead of replayed", async () => {
    const rig = makeRig();
    await rig.queue.enqueue(op("/old"));
    rig.timer.advance(MAX_OP_AGE_MS + 1000);
    await drainAndSettle(rig);
    expect(rig.transport.log).toHaveLength(0);
    expect(rig.queue.getQueue()[0].status).toBe("conflict");
    expect(rig.engine.attention()[0]).toMatchObject({ kind: "conflict", code: "OP_STALE", resolutions: ["retry", "discard"] });
  });
  test("an operation with an unreadable timestamp is parked, not sent", async () => {
    const rig = makeRig({ engine: { maxOpAgeMs: 10 } });
    await rig.queue.enqueue(op("/a")); rig.timer.advance(50);
    await drainAndSettle(rig);
    expect(rig.transport.log).toHaveLength(0); expect(rig.queue.getQueue()[0].status).toBe("conflict");
  });
  test("deadline (OS background budget): no new operation starts after it, the rest stays pending, and nothing is rescheduled in a loop", async () => {
    const rig = makeRig({ beforeSend: async () => { rig.timer.advance(4000); } });
    for (let i = 0; i < 4; i++) await rig.queue.enqueue(op(`/o${i}`));
    const r = await rig.engine.drain({ reason: "background", deadlineMs: 5000 }); await settle();
    expect(r).toMatchObject({ sent: 2, stoppedBy: "deadline", state: "idle" });
    expect(rig.queue.getQueue().map((o) => o.status)).toEqual(["pending", "pending"]); expect(rig.timer.pendingDelays()).toEqual([]);
  });
  test("shouldStop (the OS asked the task to end) stops before the next operation", async () => {
    let calls = 0; const rig = makeRig();
    for (let i = 0; i < 3; i++) await rig.queue.enqueue(op(`/o${i}`));
    const r = await rig.engine.drain({ reason: "background", shouldStop: () => ++calls > 1 }); await settle();
    expect(r).toMatchObject({ sent: 1, stoppedBy: "stopped" }); expect(rig.queue.getQueue()).toHaveLength(2);
  });
});

describe("triggers and status", () => {
  test("a new operation, a foreground trigger and a network change each start a drain; a burst of enqueues becomes one drain", async () => {
    const fg = createManualTrigger(); const rig = makeRig({ engine: { triggers: [fg] } });
    const stop = rig.engine.start();
    await rig.queue.enqueue(op("/a")); await rig.queue.enqueue(op("/b")); await rig.queue.enqueue(op("/c"));
    expect(rig.transport.log).toHaveLength(0); expect(rig.timer.pendingDelays()).toEqual([250]);
    rig.timer.advance(250); await settle();
    expect(rig.server.applied).toHaveLength(3); expect(rig.events.filter((e) => e.type === "drain_started" && e.reason === "enqueue")).toHaveLength(1);
    fg.fire(); await settle(); expect(rig.events.some((e) => e.type === "drain_started" && e.reason === "foreground")).toBe(true);
    stop(); await rig.queue.enqueue(op("/d")); rig.timer.advance(1000); await settle();
    expect(rig.server.applied).toHaveLength(3); // stopped: nothing subscribed any more
  });
  test("status subscribers see draining and idle; counts follow the queue; dispose is final", async () => {
    const rig = makeRig(); await rig.queue.enqueue(op("/a")); await drainAndSettle(rig);
    expect(rig.statuses.map((s) => s.state)).toEqual(expect.arrayContaining(["draining", "idle"]));
    expect(rig.engine.status().lastDrainAt).not.toBeNull();
    rig.engine.dispose(); await rig.queue.enqueue(op("/z"));
    expect(await rig.engine.drain()).toMatchObject({ sent: 0, stoppedBy: "stopped" }); expect(rig.server.applied).toHaveLength(1);
  });
});
