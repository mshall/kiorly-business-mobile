import { OfflineError, createOfflineQueue } from "../../../packages/offline/src";
import { createMemoryStorage, createPlaintextVaultForDevelopment } from "../../../packages/offline/src/testing";
import { FakeApiError, OWNER, makeQueue, op } from "./helpers";

describe("idempotency keys", () => {
  test("every queued write has one, unique per op, and an explicit key is kept", async () => {
    const { queue } = makeQueue();
    const a = await queue.enqueue(op); const b = await queue.enqueue(op); const c = await queue.enqueue({ ...op, idempotencyKey: "given-key-123456" });
    expect(new Set([a.idempotencyKey, b.idempotencyKey]).size).toBe(2);
    expect(a.idempotencyKey.length).toBeGreaterThan(10);
    expect(c.idempotencyKey).toBe("given-key-123456");
    expect((await queue.enqueue({ ...op, idempotencyKey: "" })).idempotencyKey.length).toBeGreaterThan(10);
  });
  test("a retry after a server error sends the same key again", async () => {
    const { queue } = makeQueue();
    const o = await queue.enqueue(op);
    const keys: string[] = [];
    await queue.flush({ owner: OWNER, send: async (x) => { keys.push(x.idempotencyKey); throw new FakeApiError(503, "DOWN", "down"); } });
    await queue.flush({ owner: OWNER, send: async (x) => { keys.push(x.idempotencyKey); return {}; } });
    expect(keys).toEqual([o.idempotencyKey, o.idempotencyKey]);
    expect(queue.getQueue()).toHaveLength(0);
  });
});

describe("FIFO per owner", () => {
  test("two owners interleaved: each flush sends only its owner's ops, oldest first", async () => {
    const { queue } = makeQueue();
    await queue.enqueue({ ...op, label: "a1" }); await queue.enqueue({ ...op, owner: "b@x.test", label: "b1" }); await queue.enqueue({ ...op, label: "a2" }); await queue.enqueue({ ...op, owner: "b@x.test", label: "b2" });
    const seen: string[] = [];
    await queue.flush({ owner: OWNER, send: async (x) => { seen.push(x.label); return {}; } });
    expect(seen).toEqual(["a1", "a2"]);
    expect(queue.getQueue().map((x) => x.label)).toEqual(["b1", "b2"]);
  });
  test("a network drop stops the replay at that op; later ops are not sent around it", async () => {
    const { queue } = makeQueue();
    for (const l of ["1", "2", "3"]) await queue.enqueue({ ...op, label: l });
    const seen: string[] = [];
    const r = await queue.flush({ owner: OWNER, send: async (x) => { seen.push(x.label); if (x.label === "2") throw new FakeApiError(0, "NETWORK", "offline"); return {}; } });
    expect(seen).toEqual(["1", "2"]); expect(r.offline).toBe(true);
    expect(queue.getQueue().map((x) => x.label)).toEqual(["2", "3"]);
  });
  test("a second flush while one is running does nothing", async () => {
    const { queue } = makeQueue();
    await queue.enqueue(op);
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const first = queue.flush({ owner: OWNER, send: async () => { await gate; return {}; } });
    await new Promise((r) => setTimeout(r, 5));
    const second = await queue.flush({ owner: OWNER, send: async () => { throw new Error("must not send twice"); } });
    expect(second).toMatchObject({ sent: 0 });
    release(); expect((await first).sent).toBe(1);
  });
  test("an op chained with `after` waits for its prerequisite and is dropped with it", async () => {
    const { queue } = makeQueue();
    const rec = await queue.enqueue({ ...op, label: "record", clinical: true, precondition: { path: "/r", base: "1" } });
    const sign = await queue.enqueue({ ...op, label: "sign-off", clinical: true, after: rec.id });
    const sent: string[] = [];
    await queue.flush({ owner: OWNER, read: async () => ({ updatedAt: "2" }), send: async (x) => { sent.push(x.label); return {}; } });
    expect(sent).toEqual([]); // record parked as a conflict, sign-off must not overtake it
    expect(queue.dependentsOf(rec.id).map((x) => x.id)).toEqual([sign.id]);
    expect(await queue.resolve(rec.id, "discard")).toBe(false); // clinical: needs confirmation
    expect(await queue.resolve(rec.id, "discard", { confirmClinical: true })).toBe(true);
    expect(queue.getQueue()).toHaveLength(0);
  });
});

describe("conflict parking, never last-write-wins", () => {
  test("a parked op is never retried or overwritten by later replays", async () => {
    const { queue } = makeQueue();
    await queue.enqueue({ ...op, clinical: true, body: { plan: "mine" }, precondition: { path: "/encounters/e1", base: "r1" } });
    const send = jest.fn(async () => ({}));
    const read = async () => ({ updatedAt: "r2", plan: "theirs" });
    await queue.flush({ owner: OWNER, send, read });
    await queue.flush({ owner: OWNER, send, read });
    await queue.flush({ owner: OWNER, send, read });
    expect(send).not.toHaveBeenCalled();
    const parked = queue.getQueue()[0];
    expect(parked).toMatchObject({ status: "conflict", error: "SERVER_CHANGED", body: { plan: "mine" } });
    expect(parked.serverState).toEqual({ updatedAt: "r2", plan: "theirs" });
    expect(queue.snapshot()).toMatchObject({ conflicts: 1, pending: 0 });
  });
  test("a server 409 parks the op with the server's copy", async () => {
    const { queue } = makeQueue();
    await queue.enqueue(op);
    await queue.flush({ owner: OWNER, send: async () => { throw new FakeApiError(409, "ENCOUNTER_CONFLICT", "changed", { current: 1 }); } });
    expect(queue.getQueue()[0]).toMatchObject({ status: "conflict", error: "ENCOUNTER_CONFLICT", serverState: { current: 1 } });
  });
  test("only a person's resolve moves a parked op back to pending", async () => {
    const { queue } = makeQueue();
    const o = await queue.enqueue({ ...op, precondition: { path: "/p", base: "a" } });
    await queue.flush({ owner: OWNER, send: jest.fn(), read: async () => ({ updatedAt: "b" }) });
    expect(queue.getQueue()[0].status).toBe("conflict");
    expect(await queue.resolve(o.id, "keepMine")).toBe(true);
    expect(queue.getQueue()[0]).toMatchObject({ status: "pending", precondition: undefined });
  });
  test("a plain retry keeps the base-revision check, only keepMine drops it", async () => {
    const { queue } = makeQueue();
    const o = await queue.enqueue({ ...op, clinical: true, precondition: { path: "/p", base: "a" } });
    const send = jest.fn(async () => ({}));
    await queue.flush({ owner: OWNER, send, read: async () => ({ updatedAt: "b" }) });
    await queue.resolve(o.id, "retry");
    expect(queue.getQueue()[0]).toMatchObject({ status: "pending", precondition: { path: "/p", base: "a" } });
    await queue.flush({ owner: OWNER, send, read: async () => ({ updatedAt: "b" }) });
    expect(send).not.toHaveBeenCalled();
    expect(queue.getQueue()[0].status).toBe("conflict");
    await queue.resolve(o.id, "keepMine");
    await queue.flush({ owner: OWNER, send, read: async () => ({ updatedAt: "b" }) });
    expect(send).toHaveBeenCalledTimes(1);
  });
  test("a later edit of the same record never overtakes a parked earlier edit (resourceKey)", async () => {
    const { queue } = makeQueue();
    await queue.enqueue({ ...op, label: "edit 1", resourceKey: "encounters/e1", precondition: { path: "/encounters/e1", base: "r1" } });
    await queue.enqueue({ ...op, label: "edit 2", resourceKey: "encounters/e1" });
    await queue.enqueue({ ...op, label: "other record", resourceKey: "encounters/e9" });
    const sent: string[] = [];
    await queue.flush({ owner: OWNER, read: async () => ({ updatedAt: "r2" }), send: async (x) => { sent.push(x.label); return {}; } });
    expect(sent).toEqual(["other record"]);
    expect(queue.getQueue().map((x) => [x.label, x.status])).toEqual([["edit 1", "conflict"], ["edit 2", "pending"]]);
  });
  test("a rejected write (4xx) needs the person; 5xx and 429 retry up to the limit", async () => {
    const { queue } = makeQueue({ maxAttempts: 3 });
    await queue.enqueue({ ...op, label: "bad" });
    await queue.flush({ owner: OWNER, send: async () => { throw new FakeApiError(422, "VALIDATION", "no"); } });
    expect(queue.getQueue()[0]).toMatchObject({ status: "failed", error: "no", attempts: 1 });
    await queue.clearOwner(); await queue.enqueue(op);
    for (let i = 0; i < 3; i++) await queue.flush({ owner: OWNER, send: async () => { throw new FakeApiError(429, "SLOW", "slow"); } });
    expect(queue.getQueue()[0]).toMatchObject({ status: "failed", attempts: 3 });
  });
  test("a plain Error is a rejection, never a retry", async () => {
    const { queue } = makeQueue();
    await queue.enqueue(op);
    await queue.flush({ owner: OWNER, send: async () => { throw new Error("boom"); } });
    expect(queue.getQueue()[0]).toMatchObject({ status: "failed", error: "boom" });
  });
});

describe("class C is not a record until a person submits and the server validates", () => {
  test("refused without a base-revision precondition and without human review", async () => {
    const { queue } = makeQueue();
    await expect(queue.enqueue({ ...op, opClass: "C", reviewedByHuman: true })).rejects.toMatchObject({ code: "OFFLINE_PRECONDITION_REQUIRED", messageKey: "offline.refused.precondition_required" });
    await expect(queue.enqueue({ ...op, opClass: "C", precondition: { path: "/p", base: "1" } })).rejects.toMatchObject({ code: "OFFLINE_REVIEW_REQUIRED", messageKey: "offline.refused.review_required" });
    await expect(queue.enqueue({ ...op, opClass: "C", precondition: { path: "/p", base: "1" }, reviewedByHuman: false })).rejects.toMatchObject({ code: "OFFLINE_REVIEW_REQUIRED" });
    const ok = await queue.enqueue({ ...op, opClass: "C", precondition: { path: "/p", base: null }, reviewedByHuman: true });
    expect(ok.opClass).toBe("C");
  });
  test("a class C op re-checks the base revision at replay", async () => {
    const { queue } = makeQueue();
    await queue.enqueue({ ...op, opClass: "C", precondition: { path: "/p", base: "1" }, reviewedByHuman: true });
    const send = jest.fn();
    await queue.flush({ owner: OWNER, send, read: async () => ({ updatedAt: "2" }) });
    expect(send).not.toHaveBeenCalled();
    expect(queue.getQueue()[0].status).toBe("conflict");
  });
});

describe("encryption at rest is the vault port's job", () => {
  test("the queue stores exactly what the vault returned: no record content in storage", async () => {
    const { queue, storage } = makeQueue();
    await queue.enqueue({ ...op, label: "Vitals · Synthetic Patient", body: { note: "synthetic secret" } });
    const raw = Object.values(storage.dump()).join("");
    expect(raw.startsWith("enc-test:")).toBe(true);
    expect(raw).not.toContain("Synthetic"); expect(raw).not.toContain("secret");
  });
  test("a vault that does not encrypt is refused unless the config opts in", async () => {
    const storage = createMemoryStorage();
    const plain = createOfflineQueue({ storage, vault: createPlaintextVaultForDevelopment(), defaultClass: "D" });
    await expect(plain.enqueue(op)).rejects.toMatchObject({ code: "OFFLINE_VAULT_UNENCRYPTED", messageKey: "offline.vault_unencrypted" });
    expect(storage.dump()).toEqual({});
    const dev = createOfflineQueue({ storage, vault: createPlaintextVaultForDevelopment(), defaultClass: "D", allowPlaintextStore: true });
    await dev.enqueue(op);
    expect(Object.keys(storage.dump())).toHaveLength(1);
  });
  test("when the vault cannot seal, nothing is queued and nothing is stored", async () => {
    const { queue, vault, storage } = makeQueue();
    vault.failNextSeal(new Error("keystore"));
    await expect(queue.enqueue(op)).rejects.toThrow("keystore");
    expect(queue.getQueue()).toHaveLength(0); expect(storage.dump()).toEqual({});
  });
  test("when the vault cannot open right now, what is stored is kept and writes are refused", async () => {
    const { queue, vault, storage } = makeQueue();
    await queue.enqueue(op);
    const before = storage.dump();
    queue.unloadForTests(); vault.failNextOpen(new Error("locked"));
    await expect(queue.enqueue({ ...op, label: "second" })).rejects.toThrow("OFFLINE_STORE_UNAVAILABLE");
    expect(storage.dump()).toEqual(before);
    expect(await queue.loadQueue()).toHaveLength(1);
  });
  test("only the owner's ops are shown, and one product's can be deleted alone", async () => {
    const { queue } = makeQueue();
    await queue.enqueue(op); await queue.enqueue({ ...op, product: "lab" }); await queue.enqueue({ ...op, owner: "other@x.test" });
    queue.setActiveOwners([OWNER]);
    expect(queue.visibleQueue()).toHaveLength(2); expect(queue.unsentCount(OWNER, "clinic")).toBe(1);
    await queue.clearOwner(OWNER, "clinic");
    expect(queue.getQueue().map((x) => `${x.owner}:${x.product}`)).toEqual([`${OWNER}:lab`, "other@x.test:clinic"]);
  });
});

describe("kill switch kuxf.offline", () => {
  test("off: no new offline write, but what is stored still replays and nothing is discarded", async () => {
    let on = true;
    const { queue } = makeQueue({ isEnabled: () => on });
    await queue.enqueue({ ...op, label: "kept" });
    on = false;
    const err = await queue.enqueue(op).catch((e) => e);
    expect(err).toBeInstanceOf(OfflineError);
    expect(err).toMatchObject({ code: "OFFLINE_DISABLED", messageKey: "offline.disabled" });
    expect(queue.getQueue()).toHaveLength(1);
    const r = await queue.flush({ owner: OWNER, send: async () => ({}) });
    expect(r.sent).toBe(1);
    on = true;
    await queue.enqueue(op);
    expect(queue.getQueue()).toHaveLength(1);
  });
});

describe("listeners", () => {
  test("onSent fires once per accepted op and a throwing listener does not break the replay", async () => {
    const { queue } = makeQueue();
    const seen: string[] = [];
    queue.onSent(() => { throw new Error("listener"); });
    queue.onSent((o) => seen.push(o.label));
    await queue.enqueue({ ...op, label: "a" }); await queue.enqueue({ ...op, label: "b" });
    const r = await queue.flush({ owner: OWNER, send: async () => ({}) });
    expect(r.sent).toBe(2); expect(seen).toEqual(["a", "b"]);
  });
  test("subscribe is notified on enqueue and unsubscribes", async () => {
    const { queue } = makeQueue();
    const fn = jest.fn(); const off = queue.subscribe(fn);
    await queue.enqueue(op); expect(fn).toHaveBeenCalled();
    off(); fn.mockClear(); await queue.enqueue(op); expect(fn).not.toHaveBeenCalled();
  });
  test("a plain-text queue written before encryption is moved under encryption", async () => {
    const { queue, storage } = makeQueue();
    await storage.set("kw-offline-queue-v1", JSON.stringify([{ ...op, id: "old", status: "pending", attempts: 0, idempotencyKey: "k", createdAt: "2026-12-01T00:00:00Z" }]));
    queue.unloadForTests();
    expect(await queue.loadQueue()).toHaveLength(1);
    expect(storage.dump()["kw-offline-queue-v1"].startsWith("enc-test:")).toBe(true);
  });
});
