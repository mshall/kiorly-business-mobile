import * as fs from "fs";
import * as path from "path";
import { CONFLICT_SCHEMA, createBackgroundSync, type SyncEvent, type SyncStatus } from "../../../packages/sync/src";
import { createFakeBackgroundPort } from "../../../packages/sync/src/testing";
import { drainAndSettle, makeRig, op, settle } from "./helpers";

const NAME = "SENTINEL-NAME-9f3a"; const PATHID = "SENTINEL-PATH-77b2"; const LABEL = "SENTINEL-LABEL-51cd"; const STATE = "SENTINEL-STATE-c0de"; const KEY = "SENTINEL-KEY-2e9b-aaaaaaaa";
const ALL = [NAME, PATHID, LABEL, STATE, KEY];

describe("sync never exposes payloads", () => {
  test("events, status, drain summaries, stored error codes and refusals carry ids, codes and counts only, across every outcome", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    const events: SyncEvent[] = []; const statuses: SyncStatus[] = []; const summaries: unknown[] = [];
    let n = 0;
    const rig = makeRig({
      withRead: false, engine: { onEvent: (e) => events.push(e) },
      fault: (req) => {
        n++;
        if (req.path.endsWith("/conflict")) return { respond: { status: "conflict", envelope: { schema: CONFLICT_SCHEMA, code: "REVISION_MISMATCH", baseRevision: "r1", serverRevision: "r2", serverState: { patient: STATE } } } };
        if (req.path.endsWith("/reject")) return { respond: { status: "rejected", code: "HTTP_422" } };
        if (req.path.endsWith("/retry")) return { respond: { status: "retry", httpStatus: 503, code: "HTTP_503" } };
        return undefined;
      },
    });
    rig.engine.subscribe((s) => statuses.push(s));
    for (const kind of ["ok", "conflict", "reject", "retry"]) await rig.queue.enqueue(op(`/patients/${PATHID}/${kind}`, { body: { name: NAME }, label: LABEL, idempotencyKey: `${KEY}-${kind}` }));
    summaries.push(await drainAndSettle(rig)); rig.timer.advance(600); await settle();
    summaries.push(await rig.engine.drain({ reason: "background", deadlineMs: 0 }));
    expect(n).toBeGreaterThan(3);
    const seen = JSON.stringify({ events, statuses, summaries, errors: rig.queue.getQueue().map((o) => o.error), codes: rig.engine.attention().map((a) => [a.code, a.kind, a.resolutions]) });
    for (const s of ALL) expect(seen).not.toContain(s);
    for (const e of events) if ("opId" in e) expect(Object.keys(e).sort().every((k) => ["type", "opId", "kind", "attempt", "replayed", "code", "delayMs"].includes(k))).toBe(true);
    for (const sp of spies) { expect(sp).not.toHaveBeenCalled(); sp.mockRestore(); }
  });
  test("what the queue keeps (including the server copy of a conflict) goes through the vault", async () => {
    const rig = makeRig({ withRead: false, fault: () => ({ respond: { status: "conflict", envelope: { schema: CONFLICT_SCHEMA, code: "REVISION_MISMATCH", baseRevision: "r1", serverRevision: "r2", serverState: { x: STATE } } } }) });
    await rig.queue.enqueue(op("/a", { body: { n: NAME } })); await drainAndSettle(rig);
    for (const v of Object.values(rig.storage.dump())) { expect(v.startsWith("enc-test:")).toBe(true); expect(v).not.toContain(NAME); }
  });
  test("the source never logs, never reaches the network or the platform, and holds no key or secret", () => {
    const dir = path.join(__dirname, "../../../packages/sync/src");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      expect(text).not.toMatch(/console\.|\bfetch\(|XMLHttpRequest|expo-|react-native|SecureStore|AsyncStorage|localStorage|indexedDB|\brequire\(/);
      expect(text).not.toMatch(/-----BEGIN|api[_-]?key|secret\s*[:=]|password\s*[:=]|bearer\s/i);
    }
  });
});

describe("OS background task (port and fakes only; device behaviour is UNVERIFIED)", () => {
  const mk = async (cap: "NONE" | "BEST_EFFORT" = "BEST_EFFORT", on = () => true) => {
    const rig = makeRig(); const port = createFakeBackgroundPort(cap);
    const bg = createBackgroundSync({ port, engine: rig.engine, isEnabled: on });
    return { rig, port, bg };
  };
  test("registers one task that requires the network; a second reconcile does not register it again", async () => {
    const { port, bg } = await mk();
    expect(await bg.reconcile()).toBe("registered"); expect(await bg.reconcile()).toBe("registered");
    expect(port.registered()).toEqual([{ id: "kiorly-sync", minimumIntervalMinutes: 15, requiresNetwork: true }]);
  });
  test("a runtime without background tasks is reported as unsupported and registers nothing", async () => {
    const { port, bg } = await mk("NONE");
    expect(await bg.reconcile()).toBe("unsupported"); expect(port.registered()).toEqual([]);
  });
  test("kill switch off: the task is unregistered and a run that still happens does nothing", async () => {
    let on = true; const { rig, port, bg } = await mk("BEST_EFFORT", () => on);
    await bg.reconcile(); await rig.queue.enqueue(op("/a")); on = false;
    expect(await port.run("kiorly-sync")).toBe("NO_DATA"); expect(rig.server.applied).toHaveLength(0);
    expect(await bg.reconcile()).toBe("disabled"); expect(port.registered()).toEqual([]);
  });
  test("a failed registration leaves it unregistered and a later reconcile can try again", async () => {
    const { port, bg } = await mk(); port.failNextRegister();
    expect(await bg.reconcile()).toBe("unregistered"); expect(await bg.reconcile()).toBe("registered");
  });
  test("a run drains and reports NEW_DATA, NO_DATA or FAILED for the OS", async () => {
    const { rig, port, bg } = await mk(); await bg.reconcile();
    expect(await port.run("kiorly-sync")).toBe("NO_DATA");
    await rig.queue.enqueue(op("/a")); expect(await port.run("kiorly-sync")).toBe("NEW_DATA"); expect(rig.server.applied).toHaveLength(1);
    const bad = makeRig({ fault: () => ({ respond: { status: "rejected", code: "HTTP_422" } }) }); const p2 = createFakeBackgroundPort();
    await createBackgroundSync({ port: p2, engine: bad.engine }).reconcile(); await bad.queue.enqueue(op("/b"));
    expect(await p2.run("kiorly-sync")).toBe("FAILED");
  });
  test("the run respects the OS budget (a safety margin is kept) and stops when the OS says it expired", async () => {
    const rig = makeRig({ beforeSend: async () => { rig.timer.advance(6000); } }); const port = createFakeBackgroundPort();
    await createBackgroundSync({ port, engine: rig.engine }).reconcile();
    for (let i = 0; i < 5; i++) await rig.queue.enqueue(op(`/o${i}`));
    await port.run("kiorly-sync", { budgetMs: 10_000 }); // 7 s of work time: ops start at 0 and 6 s, not at 12 s
    expect(rig.server.applied).toHaveLength(2);
    await port.run("kiorly-sync", { budgetMs: 600_000, expireAfterCalls: 1 }); await settle();
    expect(rig.server.applied).toHaveLength(3);
  });
  test("an engine that throws still gives the OS an answer", async () => {
    const port = createFakeBackgroundPort();
    await createBackgroundSync({ port, engine: { drain: async () => { throw new Error("x"); } } }).reconcile();
    expect(await port.run("kiorly-sync")).toBe("FAILED");
  });
});
