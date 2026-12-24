import { OfflineError, cacheKey, createDraftStore, createOfflineQueue, createReadCache, purgeAtSignOut } from "../../../packages/offline/src";
import { createMemoryStorage, createPlaintextVaultForDevelopment, createTestVault } from "../../../packages/offline/src/testing";
import { OWNER, makeCache, makeDrafts, makeQueue } from "./helpers";

const draftIn = { owner: OWNER, product: "clinic", kind: "visit-note.draft-save", payload: { assessment: "synthetic note" }, baseRevision: "r1" };
const submitIn = { humanConfirmed: true, method: "PATCH" as const, path: "/encounters/e1", label: "Visit note" };

describe("class C drafts", () => {
  test("a draft is encrypted at rest and is not sent anywhere until a person submits it", async () => {
    const { drafts, storage } = makeDrafts();
    const { queue } = makeQueue();
    const d = await drafts.save(draftIn);
    expect(d).toMatchObject({ status: "draft", baseRevision: "r1" });
    expect(Object.values(storage.dump()).join("")).not.toContain("synthetic");
    const sent = jest.fn();
    await queue.flush({ owner: OWNER, send: sent });
    expect(sent).not.toHaveBeenCalled();
    expect(queue.getQueue()).toHaveLength(0);
  });
  test("submit is refused unless a person confirmed it (typed error), and the draft stays a draft", async () => {
    const { drafts } = makeDrafts();
    const { queue } = makeQueue();
    const d = await drafts.save(draftIn);
    for (const humanConfirmed of [false, undefined as unknown as boolean, "yes" as unknown as boolean]) {
      await expect(drafts.submit(queue, OWNER, d.id, { ...submitIn, humanConfirmed })).rejects.toMatchObject({ code: "OFFLINE_REVIEW_REQUIRED", messageKey: "offline.refused.review_required" });
    }
    expect(queue.getQueue()).toHaveLength(0);
    expect((await drafts.get(OWNER, d.id))?.status).toBe("draft");
  });
  test("a confirmed submit queues a class C op with the base revision, the draft's stable idempotency key and the review flag", async () => {
    const { drafts } = makeDrafts();
    const { queue } = makeQueue();
    const d = await drafts.save(draftIn);
    const op = await drafts.submit(queue, OWNER, d.id, { ...submitIn, resourceKey: "encounters/e1" });
    expect(op).toMatchObject({ opClass: "C", reviewedByHuman: true, idempotencyKey: d.idempotencyKey, precondition: { path: "/encounters/e1", base: "r1" }, body: draftIn.payload, resourceKey: "encounters/e1" });
    const again = await drafts.submit(queue, OWNER, d.id, submitIn); // a second tap never queues a second record
    expect(again.id).toBe(op.id);
    expect(queue.getQueue()).toHaveLength(1);
    expect((await drafts.get(OWNER, d.id))?.status).toBe("queued");
    await expect(drafts.save({ ...draftIn, id: d.id })).rejects.toMatchObject({ code: "OFFLINE_DRAFT_LOCKED" });
  });
  test("when the server changed the record the submission is parked for a human, and the draft is kept", async () => {
    const { drafts } = makeDrafts();
    const { queue } = makeQueue();
    drafts.attach(queue);
    const d = await drafts.save(draftIn);
    await drafts.submit(queue, OWNER, d.id, submitIn);
    const send = jest.fn();
    await queue.flush({ owner: OWNER, send, read: async () => ({ updatedAt: "r2" }) });
    expect(send).not.toHaveBeenCalled();
    expect(queue.getQueue()[0].status).toBe("conflict");
    expect(await drafts.get(OWNER, d.id)).toBeDefined();
  });
  test("once the server accepts the submission the local draft is settled and gone", async () => {
    const { drafts } = makeDrafts();
    const { queue } = makeQueue();
    drafts.attach(queue);
    const d = await drafts.save(draftIn);
    await drafts.submit(queue, OWNER, d.id, submitIn);
    const r = await queue.flush({ owner: OWNER, send: async () => ({}), read: async () => ({ updatedAt: "r1" }) });
    expect(r.sent).toBe(1);
    expect(await drafts.list(OWNER)).toEqual([]);
  });
  test("a person only ever sees and changes their own drafts", async () => {
    const { drafts } = makeDrafts();
    const { queue } = makeQueue();
    const d = await drafts.save(draftIn);
    expect(await drafts.get("other@x.test", d.id)).toBeUndefined();
    expect(await drafts.list("other@x.test")).toEqual([]);
    await expect(drafts.save({ ...draftIn, owner: "other@x.test", id: d.id })).rejects.toMatchObject({ code: "OFFLINE_DRAFT_NOT_FOUND" });
    await expect(drafts.submit(queue, "other@x.test", d.id, submitIn)).rejects.toMatchObject({ code: "OFFLINE_DRAFT_NOT_FOUND" });
    expect(await drafts.discard("other@x.test", d.id)).toBe(false);
    expect(await drafts.discard(OWNER, d.id)).toBe(true);
  });
  test("saving updates one draft and keeps its key", async () => {
    const { drafts } = makeDrafts();
    const a = await drafts.save(draftIn);
    const b = await drafts.save({ ...draftIn, id: a.id, payload: { assessment: "edited" } });
    expect(b.idempotencyKey).toBe(a.idempotencyKey); expect(b.payload).toEqual({ assessment: "edited" });
    expect(await drafts.list(OWNER)).toHaveLength(1);
  });
  test("a vault that cannot seal means no draft; an unencrypted vault is refused; the kill switch stops new drafts", async () => {
    const storage = createMemoryStorage(); const vault = createTestVault();
    const drafts = createDraftStore({ storage, vault });
    vault.failNextSeal(new Error("keystore"));
    await expect(drafts.save(draftIn)).rejects.toThrow("keystore");
    expect(await drafts.list(OWNER)).toEqual([]);
    await expect(createDraftStore({ storage, vault: createPlaintextVaultForDevelopment() }).save(draftIn)).rejects.toMatchObject({ code: "OFFLINE_VAULT_UNENCRYPTED" });
    let on = false;
    const off = createDraftStore({ storage, vault, isEnabled: () => on });
    await expect(off.save(draftIn)).rejects.toBeInstanceOf(OfflineError);
    on = true; expect((await off.save(draftIn)).status).toBe("draft");
  });
  test("drafts survive a restart through the vault", async () => {
    const { drafts } = makeDrafts();
    await drafts.save(draftIn);
    drafts.unloadForTests();
    expect(await drafts.list(OWNER)).toHaveLength(1);
  });
});

describe("class A read cache and sign-out purge", () => {
  test("stores nothing readable, gives the copy back within a day and not after", async () => {
    let t = Date.parse("2026-12-26T10:00:00Z");
    const { cache, storage } = makeCache({ now: () => t });
    const key = cacheKey("clinic", "/patients");
    await cache.write(key, { name: "Synthetic Person" });
    expect(storage.dump()[key]).not.toContain("Synthetic");
    expect((await cache.read<{ name: string }>(key))?.data.name).toBe("Synthetic Person");
    t += 25 * 3600 * 1000;
    expect(await cache.read(key)).toBeNull();
  });
  test("the kill switch and an unencrypted vault both mean: not cached", async () => {
    const storage = createMemoryStorage();
    let on = false;
    const off = createReadCache({ storage, vault: createTestVault(), isEnabled: () => on });
    await off.write("kw-cache:clinic:/a:{}", 1); expect(storage.dump()).toEqual({});
    const plain = createReadCache({ storage, vault: createPlaintextVaultForDevelopment() });
    await plain.write("kw-cache:clinic:/a:{}", 1); expect(storage.dump()).toEqual({});
    on = true; await off.write("kw-cache:clinic:/a:{}", 1); expect(Object.keys(storage.dump())).toHaveLength(1);
  });
  test("sign-out wipes that product's cache only and keeps unsent work unless told otherwise", async () => {
    const storage = createMemoryStorage({ "kw-theme": "dark" });
    const vault = createTestVault();
    const cache = createReadCache({ storage, vault });
    const queue = createOfflineQueue({ storage, vault, defaultClass: "D" });
    const drafts = createDraftStore({ storage, vault });
    await cache.write(cacheKey("clinic", "/a"), 1); await cache.write(cacheKey("lab", "/b"), 2);
    await queue.enqueue({ product: "clinic", owner: OWNER, method: "POST" as const, path: "/x", label: "v" });
    await drafts.save(draftIn);
    const kept = await purgeAtSignOut({ cache, queue, drafts, product: "clinic", owner: OWNER });
    expect(kept).toEqual({ cachePurged: true, unsentOps: 1, unsentDrafts: 1 });
    expect(Object.keys(storage.dump()).filter((k) => k.startsWith("kw-cache:"))).toEqual([cacheKey("lab", "/b")]);
    expect(storage.dump()["kw-theme"]).toBe("dark");
    const wiped = await purgeAtSignOut({ cache, queue, drafts, product: "clinic", owner: OWNER, includeUnsent: true });
    expect(wiped).toEqual({ cachePurged: true, unsentOps: 0, unsentDrafts: 0 });
  });
  test("sign-out never throws because of the cache", async () => {
    const storage = { ...createMemoryStorage(), keys: async () => { throw new Error("disk"); } };
    const cache = createReadCache({ storage, vault: createTestVault() });
    await expect(purgeAtSignOut({ cache, product: "clinic" })).resolves.toMatchObject({ cachePurged: true });
  });
});
