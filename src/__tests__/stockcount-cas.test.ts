import { ApiError } from "@/api/errors";
import * as q from "@/offline/queue";
import { COUNT_KIND, keepMyCount } from "@/offline/countRebase";
import { countBaseMap, countResourceKey, countWriteLines, pendingCountValues, rebaseCountBody } from "@/modules/pharmacy/lib";
import { mutate } from "@/offline/mutate";
import { request } from "@/api/client";

jest.mock("@/api/client", () => ({ api: { get: jest.fn() }, request: jest.fn() }));
jest.mock("@/lib/storage", () => ({ prefs: { get: jest.fn(async () => null), set: jest.fn(async () => {}) }, secureStore: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }));

/** KUXF-05b POLICY-02: stock-count lines are compare-and-set on the counted value the counter saw, never last-write-wins. Synthetic ids only. */
const OWNER = "pharm@x.test";
const lines = [{ lotId: "a", qtyExpected: 10, qtyCounted: null as number | null }, { lotId: "b", qtyExpected: 10, qtyCounted: 4 as number | null }];

/** A fake of the pharmacy API: per-lot counted values with the same compare-and-set rule as `PUT /inventory/counts/:id/lines`. */
function fakeServer(initial: Record<string, number | null>) {
  const now = { ...initial }; const calls: unknown[] = [];
  const send = async (op: q.QueuedOp) => {
    calls.push(op.body);
    const ls = (op.body as { lines: Array<{ lotId: string; qtyCounted: number; baseQtyCounted?: number | null }> }).lines;
    const conflicts = ls.filter((l) => now[l.lotId] !== l.qtyCounted && now[l.lotId] !== (l.baseQtyCounted ?? null)).map((l) => ({ lotId: l.lotId, base: l.baseQtyCounted ?? null, current: now[l.lotId] ?? null, mine: l.qtyCounted }));
    if (conflicts.length) throw new ApiError(409, "STOCK_COUNT_CONFLICT", "changed", { conflicts });
    for (const l of ls) now[l.lotId] = l.qtyCounted;
    return {};
  };
  return { now, calls, send };
}
const enqueueCount = (id: string, body: unknown, label = "Stock count lines") => q.enqueue({ product: "pharmacy", owner: OWNER, method: "PUT", path: `/inventory/counts/${id}/lines`, body, label, kind: COUNT_KIND, clinical: true, resourceKey: countResourceKey(id) });

beforeEach(() => q.__resetForTests());

describe("W396 stock count: client sends the base it saw", () => {
  test("the payload carries baseQtyCounted for each dirty line (null for an uncounted lot)", () => {
    const bases = countBaseMap(lines);
    expect(countWriteLines([{ ...lines[0]!, qtyCounted: 7 }, { ...lines[1]!, qtyCounted: 6 }], new Set(["a", "b"]), bases)).toEqual([
      { lotId: "a", qtyCounted: 7, baseQtyCounted: null }, { lotId: "b", qtyCounted: 6, baseQtyCounted: 4 },
    ]);
  });
  test("lines the counter did not touch are not sent, and an uncounted dirty line is not sent", () => {
    expect(countWriteLines(lines, new Set(["a"]), countBaseMap(lines))).toEqual([]);
  });
});

describe("W396 stock count: queued offline, parked on conflict, never last-write-wins", () => {
  test("a queued count replays once; a second queued save on the same count chains on the first value", async () => {
    const srv = fakeServer({ a: null, b: 4 });
    await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] });
    await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 8, baseQtyCounted: 7 }] });
    const r = await q.flush({ owner: OWNER, send: srv.send });
    expect(r.sent).toBe(2); expect(srv.now.a).toBe(8); expect(q.getQueue()).toHaveLength(0);
  });
  test("another counter changed the lot meanwhile: the op is parked with the server value, the server value is untouched, and a later flush does not resend it", async () => {
    const srv = fakeServer({ a: 9, b: 4 }); // someone else counted lot a = 9 after this counter saw it uncounted
    await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] });
    const r = await q.flush({ owner: OWNER, send: srv.send });
    expect(r.conflicts).toBe(1); expect(srv.now.a).toBe(9);
    const op = q.getQueue()[0]!; expect(op.status).toBe("conflict");
    expect((op.serverState as { conflicts: Array<{ current: number }> }).conflicts[0]!.current).toBe(9);
    await q.flush({ owner: OWNER, send: srv.send });
    expect(srv.calls).toHaveLength(1);
  });
  test("a later save on the same count never overtakes a parked one (resource key)", async () => {
    const srv = fakeServer({ a: 9 });
    await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] });
    await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 8, baseQtyCounted: 7 }] });
    await q.flush({ owner: OWNER, send: srv.send });
    expect(srv.calls).toHaveLength(1); expect(q.getQueue().map((o) => o.status)).toEqual(["conflict", "pending"]);
  });
  test("a different count is independent of a parked one", async () => {
    const srv = fakeServer({ a: 9, z: null });
    await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] });
    await enqueueCount("c2", { lines: [{ lotId: "z", qtyCounted: 3, baseQtyCounted: null }] });
    const r = await q.flush({ owner: OWNER, send: srv.send });
    expect(r.sent).toBe(1); expect(srv.now.z).toBe(3);
  });
  test("discarding a stock-count conflict needs the explicit confirmation (it is a record of physical counting)", async () => {
    const srv = fakeServer({ a: 9 });
    const op = await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] });
    await q.flush({ owner: OWNER, send: srv.send });
    expect(await q.resolve(op.id, "discard")).toBe(false);
  });
});

describe("W396 keep my count re-bases on the server value (a person decided)", () => {
  test("rebaseCountBody replaces the base of conflicting lots only", () => {
    const body = { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }, { lotId: "b", qtyCounted: 6, baseQtyCounted: 4 }] };
    expect(rebaseCountBody(body, { conflicts: [{ lotId: "a", base: null, current: 9, mine: 7 }] })).toEqual({ lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: 9 }, { lotId: "b", qtyCounted: 6, baseQtyCounted: 4 }] });
  });
  test("keepMyCount queues the re-based op first and then removes the parked one; a retry succeeds and the counter's value lands", async () => {
    const srv = fakeServer({ a: 9 });
    const op = await enqueueCount("c1", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] });
    await q.flush({ owner: OWNER, send: srv.send });
    const parked = q.getQueue().find((o) => o.id === op.id)!;
    expect(await keepMyCount(parked)).toBe(true);
    expect(q.getQueue().some((o) => o.id === op.id)).toBe(false);
    const r = await q.flush({ owner: OWNER, send: srv.send });
    expect(r.sent).toBe(1); expect(srv.now.a).toBe(7);
  });
  test("an op that is not a stock-count conflict is left alone", async () => {
    const op = await q.enqueue({ product: "pharmacy", owner: OWNER, method: "POST", path: "/alerts/1/ack", body: {}, label: "ack" });
    expect(await keepMyCount(op)).toBe(false);
  });
});

describe("W396 the screen's call path", () => {
  test("offline, mutate queues the count as class D with its kind, resource key and the clinical flag", async () => {
    (request as jest.Mock).mockRejectedValueOnce(new ApiError(0, "NETWORK", "offline"));
    const r = await mutate("pharmacy", "PUT", "/inventory/counts/c1/lines", { lines: [{ lotId: "a", qtyCounted: 7, baseQtyCounted: null }] }, { label: "Stock count lines", owner: OWNER, queueable: true, kind: COUNT_KIND, clinical: true, resourceKey: countResourceKey("c1") });
    expect(r.queued).toBe(true);
    expect(q.getQueue()[0]).toMatchObject({ opClass: "D", kind: COUNT_KIND, clinical: true, resourceKey: "pharmacy.count:c1", method: "PUT" });
  });
  test("the next save is based on the value this device already queued, so it cannot conflict with its own earlier write", () => {
    const ops = [
      { status: "pending", resourceKey: "pharmacy.count:c1", body: { lines: [{ lotId: "a", qtyCounted: 7 }] } },
      { status: "pending", resourceKey: "pharmacy.count:c1", body: { lines: [{ lotId: "a", qtyCounted: 8 }] } },
      { status: "pending", resourceKey: "pharmacy.count:other", body: { lines: [{ lotId: "a", qtyCounted: 1 }] } },
      { status: "conflict", resourceKey: "pharmacy.count:c1", body: { lines: [{ lotId: "b", qtyCounted: 2 }] } },
    ];
    expect(pendingCountValues(ops, "pharmacy.count:c1")).toEqual({ a: 8 });
  });
});
