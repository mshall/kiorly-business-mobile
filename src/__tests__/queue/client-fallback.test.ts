import { createQueueClient, isValidQueueBoard } from "../../../packages/queue/src";
import type { QueueBoard, Unsupported } from "../../../packages/queue/src";
import { createFakeTimerPort, createTransportFake, createCacheFake } from "../../../packages/queue/src/testing";

const BASE_ISO = Date.parse("2026-12-25T06:00:00.000Z");
const boardAt = (offsetMs: number, pos = 2, extra?: Partial<{ label: string }>): QueueBoard => ({
  asOf: new Date(BASE_ISO + offsetMs).toISOString(),
  items: [
    { id: "t1", label: extra?.label ?? "D-001", state: "WAITING", position: pos, estimatedWaitMinutes: 10, station: null },
    { id: "t2", label: "D-999", state: "WAITING", position: 1, estimatedWaitMinutes: 5, station: null },
  ],
});
const policy = { baseMs: 100, maxMs: 1000, factor: 2, jitter: "NONE" as const, maxAttempts: 3 };

describe("transport fallback matrix (push -> sse -> poll -> offline)", () => {
  it("orders push before sse before poll regardless of config order and falls back on sync failure via CAP-05 timers", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const push = createTransportFake("push", { throwSubscribe: true });
    const sse = createTransportFake("sse", { throwSubscribe: true });
    const poll = createTransportFake("poll");
    const client = createQueueClient({ transports: [poll.transport, sse.transport, push.transport], killSwitch: () => false, backoff: policy, timer });

    const w = client.watch("t1");
    expect("getSnapshot" in w).toBe(true);
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    expect(push.subs).toEqual(["t1"]);
    expect(sse.subs).toHaveLength(0); // backoff delay before fallback, not a tight sync loop
    timer.advance(100); // CAP-05 attempt 1 delay (jitter NONE)
    expect(sse.subs).toEqual(["t1"]);
    expect(poll.subs).toHaveLength(0);
    timer.advance(200); // attempt 2 delay 200ms
    expect(poll.subs).toEqual(["t1"]);
    poll.emit(boardAt(0));
    const s = w.getSnapshot();
    expect(s.channel).toBe("poll");
    expect(s.connection).toBe("live");
    expect(s.view).toMatchObject({ position: 2, freshness: "live", asOf: boardAt(0).asOf });
    w.stop();
    expect(poll.activeSubs).toBe(0);
  });

  it("after all transports fail ends offline with LAST KNOWN view and original asOf (freshness offline, never stale live)", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const push = createTransportFake("push");
    const sse = createTransportFake("sse", { throwSubscribe: true });
    const poll = createTransportFake("poll", { throwSubscribe: true });
    const client = createQueueClient({ transports: [push.transport, sse.transport, poll.transport], killSwitch: () => false, backoff: policy, timer });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    push.emit(boardAt(0, 4)); // live view established on push
    expect(w.getSnapshot().view?.freshness).toBe("live");
    push.fail(); // push stream fails -> fallback starts
    for (let step = 0; step < 50; step++) timer.advance(500); // walk through fallbacks and bounded reconnect attempts
    const s = w.getSnapshot();
    expect(s.connection).toBe("offline");
    expect(s.view?.freshness).toBe("offline");
    expect(s.view?.asOf).toBe(boardAt(0, 4).asOf);
    expect(s.view?.position).toBe(4);
    // Storm bound: pending timers eventually 0 and advancing clock does not schedule infinite attempts forever.
    timer.advance(600_000);
    const subscribeCalls = push.subs.length + sse.subs.length + poll.subs.length;
    timer.advance(600_000);
    expect(push.subs.length + sse.subs.length + poll.subs.length).toBe(subscribeCalls);
    expect(timer.pendingCount()).toBe(0);
  });

  it("out-of-order (older asOf) and duplicate boards are ignored; monotonic asOf and listener count respected", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const sse = createTransportFake("sse");
    const client = createQueueClient({ transports: [sse.transport], killSwitch: () => false, backoff: policy, timer });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    let notified = 0;
    w.onChange(() => { notified += 1; });
    sse.emit(boardAt(10_000, 5));
    expect(w.getSnapshot().view?.asOf).toBe(boardAt(10_000).asOf);
    expect(notified).toBe(1);
    sse.emit(boardAt(5_000, 9)); // older asOf -> ignored
    expect(w.getSnapshot().view?.position).toBe(5);
    expect(notified).toBe(1);
    sse.emit(boardAt(10_000, 5)); // duplicate identical board -> ignored
    expect(notified).toBe(1);
    sse.emit(boardAt(20_000, 2)); // newer -> applied
    expect(w.getSnapshot().view?.position).toBe(2);
    expect(w.getSnapshot().view?.asOf).toBe(boardAt(20_000).asOf);
    expect(notified).toBe(2);
  });

  it("generation guard: late updates or failures from an already-unsubscribed push transport after failover to SSE are ignored", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const push = createTransportFake("push");
    const sse = createTransportFake("sse");
    const client = createQueueClient({ transports: [push.transport, sse.transport], killSwitch: () => false, backoff: policy, timer });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    push.emit(boardAt(0, 3));
    push.fail();
    timer.advance(100); // fail over to SSE
    expect(sse.activeSubs).toBe(1);
    expect(push.activeSubs).toBe(0);
    push.emit(boardAt(99_000, 99)); // stale push update after unsubscribe -> must be ignored
    push.fail(); // stale push failure -> must NOT tear down SSE
    expect(sse.activeSubs).toBe(1);
    expect(sse.unsubscribeCount).toBe(0);
    expect(w.getSnapshot().view?.asOf).toBe(boardAt(0).asOf);
  });

  it("kill switch flips ON mid-watch -> unsubscribes transport, clears timers and shows static front-desk notice", () => {
    let killed = false;
    const timer = createFakeTimerPort(BASE_ISO);
    const push = createTransportFake("push");
    const sse = createTransportFake("sse", { throwSubscribe: true });
    const client = createQueueClient({ transports: [push.transport, sse.transport], killSwitch: () => killed, backoff: policy, timer });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    push.emit(boardAt(0, 1));
    killed = true;
    w.checkKillSwitch();
    const s = w.getSnapshot();
    expect(s).toMatchObject({ connection: "front_desk", frontDeskNotice: true });
    expect(push.activeSubs).toBe(0);
    expect(timer.pendingCount()).toBe(0);
  });

  it("watch() at start with killSwitch true returns Unsupported reason kill_switch and starts nothing; empty transports -> transport_unavailable", () => {
    const timer = createFakeTimerPort();
    const push = createTransportFake("push");
    const client = createQueueClient({ transports: [push.transport], killSwitch: () => true, backoff: policy, timer });
    const r = client.watch("t1") as Unsupported;
    expect(r).toMatchObject({ supported: false, status: "unsupported", reason: "kill_switch" });
    expect(push.subs).toHaveLength(0);
    const empty = createQueueClient({ transports: [], killSwitch: () => false, backoff: policy, timer }).watch("t1") as Unsupported;
    expect(empty.reason).toBe("transport_unavailable");
  });

  it("rejects invalid transport boards (free-text label) without applying them", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const sse = createTransportFake("sse");
    const client = createQueueClient({ transports: [sse.transport], killSwitch: () => false, backoff: policy, timer });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    sse.emit(boardAt(0, 1));
    sse.emit({ asOf: boardAt(10_000).asOf, items: [{ id: "t1", label: "Patient Full Name", state: "WAITING", position: 9 }] } as QueueBoard);
    expect(isValidQueueBoard({ asOf: boardAt(0).asOf, items: [] })).toBe(true);
    expect(w.getSnapshot().view?.position).toBe(1);
    expect(w.getSnapshot().view?.ticketLabel).toBe("D-001");
  });
});

describe("class A single-ticket cache (own view only, never board or other tickets)", () => {
  it("caches ONLY own QueueView JSON (never other ticket labels or board arrays) and seeds view with preserved asOf", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const sse = createTransportFake("sse");
    const cache = createCacheFake();
    const client = createQueueClient({ transports: [sse.transport], killSwitch: () => false, backoff: policy, timer, cache });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    sse.emit(boardAt(0, 3));
    const rawValues = Object.values(cache.data);
    expect(rawValues.length).toBe(1);
    expect(rawValues[0]).toContain("D-001");
    expect(rawValues[0]).not.toContain("D-999"); // other ticket label never cached
    const parsed = JSON.parse(rawValues[0]!);
    expect(Array.isArray(parsed.items)).toBe(false);

    // Offline new watch on second client with failing transport -> last known view seeded with original asOf, offline freshness after failure
    const timer2 = createFakeTimerPort(BASE_ISO + 120_000);
    const badPush = createTransportFake("push", { throwSubscribe: true });
    const badSse = createTransportFake("sse", { throwSubscribe: true });
    const badPoll = createTransportFake("poll", { throwSubscribe: true });
    const client2 = createQueueClient({ transports: [badPush.transport, badSse.transport, badPoll.transport], killSwitch: () => false, backoff: policy, timer: timer2, cache });
    const w2 = client2.watch("t1");
    if (!("getSnapshot" in w2)) throw new Error("expected Watch");
    for (let i = 0; i < 60; i++) timer2.advance(1000);
    expect(w2.getSnapshot().view?.asOf).toBe(boardAt(0).asOf);
    expect(w2.getSnapshot().view?.freshness).toBe("offline");

    client2.clearCachedView("t1");
    expect(Object.keys(cache.data)).toHaveLength(0);
  });

  it("cache read/write exceptions never break live watch", () => {
    const timer = createFakeTimerPort(BASE_ISO);
    const sse = createTransportFake("sse");
    const cache = createCacheFake(new Error("cache IO broken"));
    const client = createQueueClient({ transports: [sse.transport], killSwitch: () => false, backoff: policy, timer, cache });
    const w = client.watch("t1");
    if (!("getSnapshot" in w)) throw new Error("expected Watch");
    sse.emit(boardAt(0, 1));
    expect(w.getSnapshot().view?.position).toBe(1);
  });
});
