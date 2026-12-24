import { CONFLICT_SCHEMA, SyncError, classifyHttpResponse, type SyncEngine } from "../../../packages/sync/src";
import { createFakeBackgroundPort } from "../../../packages/sync/src/testing";
import { createBackgroundSync } from "../../../packages/sync/src";
import { OWNER, drainAndSettle, makeRig, op, settle, type Rig } from "./helpers";

const person = { confirmedByPerson: true } as const;
const sends = (rig: Rig) => rig.transport.log.length;

describe("a base revision mismatch parks the operation for a person", () => {
  test("detected before sending (the queue reads the server copy): nothing is sent, nothing is overwritten", async () => {
    const rig = makeRig();
    rig.server.bump("/enc/1"); // another user saved r1 while this device was offline
    await rig.queue.enqueue(op("/enc/1", { precondition: { path: "/enc/1", base: "r0" }, clinical: true, kind: "visit.edit" }));
    const r = await drainAndSettle(rig);
    expect(r).toMatchObject({ sent: 0, conflicts: 1 }); expect(sends(rig)).toBe(0); expect(rig.server.applied).toHaveLength(0);
    const [item] = rig.engine.attention();
    expect(item).toMatchObject({ kind: "conflict", code: "REVISION_MISMATCH", clinical: true, opKind: "visit.edit" });
    expect(item.envelope).toMatchObject({ baseRevision: "r0", serverRevision: "r1" });
    expect(item.resolutions).toEqual(["retry", "discard"]); // clinical: keepMine is not offered unless the server lists it
  });
  test("detected by the server (409 with the typed envelope): parked with the envelope; the server copy is kept for the resolution screen", async () => {
    const rig = makeRig({ withRead: false });
    rig.server.bump("/enc/2");
    await rig.queue.enqueue(op("/enc/2", { precondition: { path: "/enc/2", base: "r0" } }));
    const r = await drainAndSettle(rig);
    expect(r).toMatchObject({ sent: 0, conflicts: 1 }); expect(sends(rig)).toBe(1); expect(rig.server.applied).toHaveLength(0);
    expect(rig.queue.getQueue()[0]).toMatchObject({ status: "conflict", error: "REVISION_MISMATCH" });
    expect(rig.queue.getQueue()[0].serverState).toMatchObject({ schema: CONFLICT_SCHEMA, serverRevision: "r1" });
    expect(rig.engine.attention()[0].resolutions).toEqual(["keepMine", "retry", "discard"]);
  });
  test("an unparseable 409 body still parks the operation (UNPARSEABLE): never applied, never retried", async () => {
    const rig = makeRig({ fault: () => ({ respond: classifyHttpResponse({ status: 409, body: "<html>proxy</html>" }) }) });
    await rig.queue.enqueue(op("/a")); await drainAndSettle(rig);
    expect(rig.engine.attention()[0]).toMatchObject({ code: "UNPARSEABLE", resolutions: ["retry", "discard"] });
    expect(rig.server.applied).toHaveLength(0);
  });
  test("a reused idempotency key is a client bug: rejected for a person, never read as a conflict, never retried", async () => {
    const rig = makeRig({ fault: () => ({ respond: classifyHttpResponse({ status: 409, body: { code: "IDEMPOTENCY_KEY_REUSED" } }) }) });
    await rig.queue.enqueue(op("/a")); await drainAndSettle(rig); rig.timer.advance(600_000); await settle();
    expect(rig.queue.getQueue()[0]).toMatchObject({ status: "failed", error: "IDEMPOTENCY_KEY_REUSED" }); expect(sends(rig)).toBe(1);
  });
});

describe("a parked operation is never auto-retried", () => {
  test("repeated drains, backoff timers, network flaps, foreground triggers and a background run never send it again", async () => {
    const rig = makeRig({ withRead: false });
    rig.server.bump("/enc/3");
    await rig.queue.enqueue(op("/enc/3", { precondition: { path: "/enc/3", base: "r0" } }));
    await drainAndSettle(rig);
    expect(sends(rig)).toBe(1);
    const stop = rig.engine.start();
    for (let i = 0; i < 3; i++) await drainAndSettle(rig);
    rig.timer.advance(24 * 3_600_000); await settle();
    rig.network.set("OFFLINE"); rig.network.set("FAST"); await settle();
    const bg = createFakeBackgroundPort(); const sync = createBackgroundSync({ port: bg, engine: rig.engine });
    await sync.reconcile(); await bg.run("kiorly-sync"); await settle();
    stop();
    expect(sends(rig)).toBe(1); expect(rig.queue.getQueue()[0].status).toBe("conflict"); expect(rig.server.applied).toHaveLength(0);
  });
  test("a conflict does not block other records: later operations on other records still replay", async () => {
    const rig = makeRig({ withRead: false });
    rig.server.bump("/enc/4");
    await rig.queue.enqueue(op("/enc/4", { precondition: { path: "/enc/4", base: "r0" } })); await rig.queue.enqueue(op("/other/1"));
    await drainAndSettle(rig);
    expect(rig.server.applied.map((a) => a.path)).toEqual(["/other/1"]); expect(rig.engine.status()).toMatchObject({ conflicts: 1, pending: 0 });
  });
  test("a later edit of the SAME record never overtakes its parked earlier edit (resource key)", async () => {
    const rig = makeRig({ withRead: false });
    rig.server.bump("/enc/5");
    await rig.queue.enqueue(op("/enc/5", { precondition: { path: "/enc/5", base: "r0" }, resourceKey: "enc/5" })); await rig.queue.enqueue(op("/enc/5", { resourceKey: "enc/5", body: { second: true } }));
    await drainAndSettle(rig); await drainAndSettle(rig);
    expect(rig.server.applied).toHaveLength(0); expect(sends(rig)).toBe(1);
  });
});

describe("resolution is a person's decision", () => {
  const parked = async (clinical = false) => {
    const rig = makeRig({ withRead: false });
    rig.server.bump("/enc/6");
    await rig.queue.enqueue(op("/enc/6", { precondition: { path: "/enc/6", base: "r0" }, clinical, body: { note: "mine", baseUpdatedAt: "r0" } })); await drainAndSettle(rig);
    return { rig, id: rig.queue.getQueue()[0].id };
  };
  test("the engine API refuses to resolve without the explicit person flag", async () => {
    const { rig, id } = await parked();
    await expect(rig.engine.resolve("main", id, "keepMine", {} as never)).rejects.toMatchObject({ code: "SYNC_PERSON_REQUIRED" });
    await expect(rig.engine.resolve("main", id, "keepMine", undefined as never)).rejects.toBeInstanceOf(SyncError);
    expect(rig.queue.getQueue()[0].status).toBe("conflict");
  });
  test("unknown lane, unknown operation and a choice outside the allowed list are typed refusals", async () => {
    const { rig, id } = await parked(true);
    await expect(rig.engine.resolve("nope", id, "retry", person)).rejects.toMatchObject({ code: "SYNC_LANE_UNKNOWN" });
    await expect(rig.engine.resolve("main", "missing", "retry", person)).rejects.toMatchObject({ code: "SYNC_NOT_PARKED" });
    await expect(rig.engine.resolve("main", id, "keepMine", person)).rejects.toMatchObject({ code: "SYNC_RESOLUTION_NOT_ALLOWED" }); // clinical, server did not list it
  });
  test("keepMine (non-clinical, a person decided): the op replays WITHOUT its base revision and without the guard field, and only then does the server apply it", async () => {
    const { rig, id } = await parked();
    expect(rig.server.applied).toHaveLength(0);
    expect(await rig.engine.resolve("main", id, "keepMine", person)).toBe(true); await settle();
    expect(rig.server.applied).toHaveLength(1);
    expect(rig.transport.log[1].baseRevision).toBeNull(); expect(rig.transport.log[1].body).toEqual({ note: "mine" });
    expect(rig.transport.log[1].idempotencyKey).toBe(rig.transport.log[0].idempotencyKey);
  });
  test("retry keeps the base-revision check: a record that moved parks again instead of being overwritten", async () => {
    const { rig, id } = await parked();
    await rig.engine.resolve("main", id, "retry", person); await settle();
    expect(rig.server.applied).toHaveLength(0); expect(rig.queue.getQueue()[0].status).toBe("conflict"); expect(sends(rig)).toBe(2);
  });
  test("discard of a clinical operation needs the explicit clinical confirmation", async () => {
    const { rig, id } = await parked(true);
    expect(await rig.engine.resolve("main", id, "discard", person)).toBe(false); expect(rig.queue.getQueue()).toHaveLength(1);
    expect(await rig.engine.resolve("main", id, "discard", { ...person, confirmClinical: true })).toBe(true); expect(rig.queue.getQueue()).toHaveLength(0);
  });
  test("a finalised record can only be discarded: keepMine and retry are refused, the server is never asked again", async () => {
    const rig = makeRig({ withRead: false });
    rig.server.finalise("/enc/7"); await rig.queue.enqueue(op("/enc/7")); await drainAndSettle(rig);
    const [it] = rig.engine.attention();
    expect(it).toMatchObject({ code: "ALREADY_FINAL", resolutions: ["discard"] });
    for (const a of ["keepMine", "retry"] as const) await expect(rig.engine.resolve("main", it.opId, a, person)).rejects.toMatchObject({ code: "SYNC_RESOLUTION_NOT_ALLOWED" });
    expect(sends(rig)).toBe(1);
  });
  test("no code path applies a clinical write over a changed record without a person: server applications stay at zero until someone resolves", async () => {
    const rig = makeRig();
    rig.server.bump("/enc/8");
    for (let i = 0; i < 3; i++) await rig.queue.enqueue(op("/enc/8", { clinical: true, precondition: { path: "/enc/8", base: "r0" }, resourceKey: "enc/8" }));
    for (let i = 0; i < 4; i++) { await drainAndSettle(rig); rig.timer.advance(3_600_000); await settle(); }
    expect(rig.server.applied).toHaveLength(0);
  });
  test("a failed operation can be retried or discarded by a person", async () => {
    let fail = true; const rig = makeRig({ fault: () => (fail ? { respond: { status: "rejected", code: "HTTP_422" } } : undefined) });
    await rig.queue.enqueue(op("/f")); await drainAndSettle(rig);
    const [it] = rig.engine.attention(); expect(it).toMatchObject({ kind: "failed", resolutions: ["retry", "discard"] });
    fail = false; await rig.engine.resolve("main", it.opId, "retry", person); await settle();
    expect(rig.server.applied).toHaveLength(1);
  });
  test("attention lists only the signed-in owner's parked operations", async () => {
    const rig = makeRig({ withRead: false }); rig.server.finalise("/x");
    await rig.queue.enqueue(op("/x", { owner: "other@x.test" })); await rig.queue.enqueue(op("/x")); await drainAndSettle(rig);
    expect(rig.engine.attention()).toHaveLength(1); expect(rig.engine.status().conflicts).toBe(1);
    void (rig.engine as SyncEngine); expect(OWNER).toBeTruthy();
  });
});
