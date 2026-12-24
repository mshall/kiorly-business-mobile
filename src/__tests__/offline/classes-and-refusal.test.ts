import {
  CLASS_RULES, DEFAULT_OPERATIONS, ONLINE_ONLY_CATEGORIES, OFFLINE_CLASSES, OfflineError, createOperationRegistry, isOfflineError, resolveQueueClass,
} from "../../../packages/offline/src";
import { OWNER, makeQueue, op } from "./helpers";

const registry = createOperationRegistry(DEFAULT_OPERATIONS);

describe("class table", () => {
  test("five classes; only B, C and D enter the queue; E is online only and A is a cache", () => {
    expect([...OFFLINE_CLASSES]).toEqual(["A", "B", "C", "D", "E"]);
    expect(Object.entries(CLASS_RULES).filter(([, r]) => r.queueable).map(([c]) => c)).toEqual(["B", "C", "D"]);
    expect(CLASS_RULES.A.purgeAtSignOut).toBe(true);
    expect(CLASS_RULES.C).toMatchObject({ basePrecondition: true, humanReview: true, encrypted: true });
    expect(CLASS_RULES.D.conflictParking).toBe(true);
    expect(CLASS_RULES.E).toMatchObject({ queueable: false });
  });
  test("the online-only list is exactly the founder rule", () => {
    expect([...ONLINE_ONLY_CATEGORIES].sort()).toEqual(["clinical_order", "dispensing", "identity_change", "payment", "prescription_send", "prescription_sign", "result_approval", "result_release"]);
  });
  test("the default registry puts every online-only category in class E and nothing else there", () => {
    const e = DEFAULT_OPERATIONS.filter((o) => o.opClass === "E");
    expect(e.map((o) => o.category).sort()).toEqual([...ONLINE_ONLY_CATEGORIES].sort());
    expect(DEFAULT_OPERATIONS.filter((o) => o.opClass !== "E").every((o) => !o.category)).toBe(true);
    expect(Object.fromEntries(DEFAULT_OPERATIONS.filter((o) => o.opClass !== "E").map((o) => [o.kind, o.opClass]))).toEqual({
      "alert.acknowledge": "B", "inbox.read-mark": "B", "visit-note.draft-save": "C", "patient.registration-draft": "C", "home-visit.status": "D", "vitals.quick": "D", "specimen.collect": "D",
    });
  });
  test("registry validation", () => {
    expect(() => createOperationRegistry([{ kind: "a", opClass: "D" }, { kind: "a", opClass: "B" }])).toThrow(/duplicate/);
    expect(() => createOperationRegistry([{ kind: "p", opClass: "E" }])).toThrow(/category/);
    expect(() => createOperationRegistry([{ kind: "p", opClass: "D", category: "payment" }])).toThrow(/class D/);
    expect(() => createOperationRegistry([{ kind: "", opClass: "D" }])).toThrow(/required/);
  });
});

describe("class E is refused by the queue with a typed error and a UI-safe message key", () => {
  test.each([...ONLINE_ONLY_CATEGORIES])("category %s is refused even when the caller says class D", async (category) => {
    const { queue, storage } = makeQueue();
    const err = await queue.enqueue({ ...op, opClass: "D", category }).catch((e) => e);
    expect(isOfflineError(err)).toBe(true);
    expect(err).toBeInstanceOf(OfflineError);
    expect(err).toMatchObject({ code: "OFFLINE_CLASS_E_REFUSED", messageKey: "offline.refused.online_only", category, message: "OFFLINE_CLASS_E_REFUSED" });
    expect(queue.getQueue()).toHaveLength(0);
    expect(storage.dump()).toEqual({}); // nothing was written
  });
  test.each(DEFAULT_OPERATIONS.filter((o) => o.opClass === "E").map((o) => [o.kind, o.category]))("registered kind %s is refused", async (kind, category) => {
    const { queue } = makeQueue({ registry });
    await expect(queue.enqueue({ ...op, kind })).rejects.toMatchObject({ code: "OFFLINE_CLASS_E_REFUSED", category });
  });
  test("an explicit class E is refused; a class A write is not queueable", async () => {
    const { queue } = makeQueue();
    await expect(queue.enqueue({ ...op, opClass: "E" })).rejects.toMatchObject({ code: "OFFLINE_CLASS_E_REFUSED", messageKey: "offline.refused.online_only" });
    await expect(queue.enqueue({ ...op, opClass: "A" })).rejects.toMatchObject({ code: "OFFLINE_CLASS_NOT_QUEUEABLE" });
  });
  test("a registered E kind cannot be relabelled into a queue class", async () => {
    const { queue } = makeQueue({ registry });
    await expect(queue.enqueue({ ...op, kind: "payment.take", opClass: "D" })).rejects.toMatchObject({ code: "OFFLINE_CLASS_MISMATCH" });
    await expect(queue.enqueue({ ...op, kind: "payment.take", opClass: "D", category: "payment" })).rejects.toMatchObject({ code: "OFFLINE_CLASS_MISMATCH" });
  });
  test("with a registry an unregistered kind is refused (fail closed)", async () => {
    const { queue } = makeQueue({ registry });
    await expect(queue.enqueue({ ...op, kind: "made.up" })).rejects.toMatchObject({ code: "OFFLINE_CLASS_UNKNOWN", messageKey: "offline.refused.class_unknown" });
  });
  test("without a default class an op with no class and no kind is refused", async () => {
    const { queue } = makeQueue({ defaultClass: undefined });
    await expect(queue.enqueue(op)).rejects.toMatchObject({ code: "OFFLINE_CLASS_REQUIRED" });
  });
  test("a read is not a write; an owner is required", async () => {
    const { queue } = makeQueue();
    await expect(queue.enqueue({ ...op, method: "GET" })).rejects.toMatchObject({ code: "OFFLINE_NOT_A_WRITE" });
    await expect(queue.enqueue({ ...op, owner: "" })).rejects.toMatchObject({ code: "OFFLINE_OWNER_REQUIRED" });
  });
  test("registered B, C and D kinds are accepted (C with its preconditions)", async () => {
    const { queue } = makeQueue({ registry });
    const b = await queue.enqueue({ ...op, kind: "alert.acknowledge" });
    const d = await queue.enqueue({ ...op, kind: "vitals.quick", clinical: true });
    const c = await queue.enqueue({ ...op, kind: "visit-note.draft-save", precondition: { path: "/encounters/e1", base: "r1" }, reviewedByHuman: true });
    expect([b.opClass, d.opClass, c.opClass]).toEqual(["B", "D", "C"]);
  });
  test("resolveQueueClass is the one decision point", () => {
    expect(resolveQueueClass({ opClass: "D" }, {})).toBe("D");
    expect(() => resolveQueueClass({ category: "dispensing" }, { defaultClass: "D" })).toThrow(OfflineError);
    expect(resolveQueueClass({}, { defaultClass: "B" })).toBe("B");
  });
});

describe("replay is a second line of defence", () => {
  test("a stored online-only op (older build, edited store) is never sent and is marked failed", async () => {
    const { queue, storage, vault } = makeQueue();
    const stored = [
      { ...op, id: "x1", idempotencyKey: "k1", createdAt: "2026-12-01T00:00:00Z", attempts: 0, status: "pending", opClass: "E" },
      { ...op, id: "x2", idempotencyKey: "k2", createdAt: "2026-12-01T00:00:01Z", attempts: 0, status: "pending", opClass: "D", category: "payment" },
      { ...op, id: "x3", idempotencyKey: "k3", createdAt: "2026-12-01T00:00:02Z", attempts: 0, status: "pending", opClass: "D" },
    ];
    await storage.set("kw-offline-queue-v1", await vault.seal(JSON.stringify(stored)));
    queue.unloadForTests();
    const sent: string[] = [];
    const r = await queue.flush({ owner: OWNER, send: async (o) => { sent.push(o.id); return {}; } });
    expect(sent).toEqual(["x3"]);
    expect(r).toMatchObject({ sent: 1, refused: 2, failed: 2 });
    expect(queue.getQueue().map((o) => [o.id, o.status, o.error])).toEqual([["x1", "failed", "OFFLINE_CLASS_E_REFUSED"], ["x2", "failed", "OFFLINE_CLASS_E_REFUSED"]]);
  });
  test("an op stored before classes existed is read as class D (what the Biz queueable list was)", async () => {
    const { queue, storage, vault } = makeQueue();
    await storage.set("kw-offline-queue-v1", await vault.seal(JSON.stringify([{ ...op, id: "old", idempotencyKey: "k", createdAt: "2026-12-01T00:00:00Z", attempts: 0, status: "pending" }])));
    queue.unloadForTests();
    expect((await queue.loadQueue())[0].opClass).toBe("D");
    const r = await queue.flush({ owner: OWNER, send: async () => ({}) });
    expect(r.sent).toBe(1);
  });
});
