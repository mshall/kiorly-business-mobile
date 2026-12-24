import { createMemoryStorage } from "../../../packages/offline/src/testing";
import { createFakeServer } from "../../../packages/sync/src/testing";
import type { Fault } from "../../../packages/sync/src/testing";
import { makeRig, op, settle } from "./helpers";

/**
 * "Crash" = the process dies in the middle of a request: the promise never settles and the engine is abandoned.
 * A new process (new queue and engine over the SAME storage and server) must finish the work with every write applied exactly once.
 */
const PATHS = ["/a", "/b", "/c"];

async function firstProcess(storage: ReturnType<typeof createMemoryStorage>, server = createFakeServer(), crash?: { at: number; fault: Fault }) {
  const rig = makeRig({ storage, server, fault: (_r, n) => (crash && n === crash.at ? crash.fault : undefined) });
  for (const p of PATHS) await rig.queue.enqueue(op(p));
  const keys = rig.queue.getQueue().map((o) => o.idempotencyKey);
  void rig.engine.drain();
  await settle(15);
  rig.engine.dispose(); // the process is gone: nothing of it runs again
  return { rig, keys };
}
async function secondProcess(storage: ReturnType<typeof createMemoryStorage>, server: ReturnType<typeof createFakeServer>) {
  const rig = makeRig({ storage, server });
  await rig.queue.loadQueue();
  await rig.engine.drain(); await settle();
  return rig;
}

describe("crash in the middle of a request: replay is safe", () => {
  for (const fault of ["hang_before", "hang_after"] as const) for (const at of [1, 2, 3]) {
    test(`${fault} on request ${at} of 3: after restart every write was applied exactly once, with the same keys`, async () => {
      const storage = createMemoryStorage(); const server = createFakeServer();
      const { rig: p1, keys } = await firstProcess(storage, server, { at, fault });
      expect(p1.transport.log).toHaveLength(at); // it really stopped at the crash point
      const p2 = await secondProcess(storage, server);
      expect(server.applied.map((a) => a.path).sort()).toEqual([...PATHS]);
      expect(server.applied.map((a) => a.key).sort()).toEqual([...keys].sort());
      expect(p2.queue.getQueue()).toHaveLength(0); expect(p2.engine.status()).toMatchObject({ state: "idle", pending: 0, failed: 0, conflicts: 0 });
      for (const q of p2.transport.log) expect(keys).toContain(q.idempotencyKey);
    });
  }
  test("a write the server applied before the crash is answered with its stored result on replay (replayed: true), never applied twice", async () => {
    const storage = createMemoryStorage(); const server = createFakeServer();
    await firstProcess(storage, server, { at: 2, fault: "hang_after" });
    const before = server.applied.length;
    expect(before).toBe(2); // /a and /b were applied; the crash came after the server wrote /b
    const events: unknown[] = [];
    const rig = makeRig({ storage, server, engine: { onEvent: (e) => events.push(e) } });
    await rig.queue.loadQueue(); await rig.engine.drain(); await settle();
    expect(events.filter((e) => (e as { type: string; replayed?: boolean }).type === "op_sent" && (e as { replayed: boolean }).replayed)).toHaveLength(2);
    expect(server.applied).toHaveLength(3);
  });
  test("the response is lost on the wire (not a crash): the op stays pending, the retry carries the same key, the server applies it once", async () => {
    const storage = createMemoryStorage(); const server = createFakeServer();
    const rig = makeRig({ storage, server, fault: (_r, n) => (n === 2 ? "lose_response" : undefined) });
    for (const p of PATHS) await rig.queue.enqueue(op(p));
    await rig.engine.drain(); await settle();
    expect(server.applied.map((a) => a.path)).toEqual(["/a", "/b"]); expect(rig.engine.status().state).toBe("backing_off");
    rig.timer.advance(500); await settle();
    expect(server.applied.map((a) => a.path)).toEqual(["/a", "/b", "/c"]);
    const keysOfB = rig.transport.log.filter((q) => q.path === "/b").map((q) => q.idempotencyKey); expect(keysOfB).toHaveLength(2); expect(new Set(keysOfB).size).toBe(1);
  });
  test("the device cannot save the queue after a drain (storage error): the engine reports it, backs off, and a restart replays with the same keys without a second application", async () => {
    const storage = createMemoryStorage(); const server = createFakeServer(); const events: { type: string; code?: string }[] = [];
    const rig = makeRig({ storage, server, engine: { onEvent: (e) => events.push(e as never) } });
    for (const p of PATHS) await rig.queue.enqueue(op(p));
    storage.failNextSet(new Error("disk full"));
    await rig.engine.drain(); await settle();
    expect(server.applied).toHaveLength(3);
    expect(events).toContainEqual({ type: "drain_error", code: "SYNC_FLUSH_FAILED" }); expect(rig.engine.status().state).toBe("error");
    expect(rig.timer.pendingDelays()).toEqual([500]);
    rig.engine.dispose();
    const p2 = await secondProcess(storage, server); // storage still has all three
    expect(server.applied).toHaveLength(3); expect(p2.queue.getQueue()).toHaveLength(0); expect(server.received).toHaveLength(6);
  });
  test("a crash while the OS background task runs (deadline cut) loses nothing: the next process finishes the rest", async () => {
    const storage = createMemoryStorage(); const server = createFakeServer();
    const rig = makeRig({ storage, server, beforeSend: async () => { rig.timer.advance(10_000); } });
    for (const p of PATHS) await rig.queue.enqueue(op(p));
    await rig.engine.drain({ reason: "background", deadlineMs: 5000 }); await settle();
    expect(server.applied).toHaveLength(1); rig.engine.dispose();
    const p2 = await secondProcess(storage, server);
    expect(server.applied.map((a) => a.path).sort()).toEqual([...PATHS]); expect(p2.queue.getQueue()).toHaveLength(0);
  });
  test("the ops stored by the first process are still sealed by the vault (no plain text in storage)", async () => {
    const storage = createMemoryStorage(); await firstProcess(storage);
    for (const v of Object.values(storage.dump())) expect(v.startsWith("enc-test:")).toBe(true);
  });
});
