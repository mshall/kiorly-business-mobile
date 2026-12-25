import { createVaultDraftPersistence, isSmartFormsError, SmartFormsError } from "../../../packages/smart-forms/src";
import { createMemoryKeyValueStore, createReversibleTestVault, createPlaintextTestVault, createManualClock } from "../../../packages/smart-forms/src/testing";
import { createMemoryStorage, createTestVault, createPlaintextVaultForDevelopment } from "../../../packages/offline/src/testing";
import { assertOfflinePortCompatibility } from "./helpers";

const baseInput = (expectedRevision: number | null, values: Record<string, unknown> = { text: "synthetic secret draft" }, nowMs = 1000) => ({
  owner: "owner-a", formId: "f1", product: "clinic", kind: "visit-note.draft-save", values, baseRevision: "r1",
  expectedRevision, idempotencyKey: "idem-stable-1", nowMs,
});

describe("vault-backed persistence adapter (ports only, encrypted at rest, CAS)", () => {
  it("is structurally compatible with @kiorly/offline storage and vault instances and never stores plaintext", async () => {
    const storage = createMemoryStorage();
    const vault = createTestVault();
    const { storage: ks, vault: vp } = assertOfflinePortCompatibility(storage, vault);
    const p = createVaultDraftPersistence({ storage: ks, vault: vp });
    const d = await p.save(baseInput(null));
    expect(d.revision).toBe(1);
    const raw = Object.values(storage.dump())[0]!;
    expect(raw.length).toBeGreaterThan(0);
    expect(vault.isSealed(raw)).toBe(true);
    expect(raw).not.toContain("synthetic secret draft");
    expect(Object.keys(storage.dump())[0]).not.toContain("owner-a"); // no owner identifier in storage key
    const loaded = await p.load("owner-a", "f1");
    expect(loaded?.values).toEqual({ text: "synthetic secret draft" });
  });

  it("refuses unencrypted vaults on load and save (both our fake and offline dev plaintext vault)", async () => {
    for (const v of [createPlaintextTestVault(), createPlaintextVaultForDevelopment()]) {
      const p = createVaultDraftPersistence({ storage: createMemoryKeyValueStore(), vault: v });
      await expect(p.load("owner-a", "f1")).rejects.toMatchObject({ code: "SMART_FORMS_VAULT_UNENCRYPTED" });
      await expect(p.save(baseInput(null))).rejects.toMatchObject({ code: "SMART_FORMS_VAULT_UNENCRYPTED" });
    }
  });

  it("preserves stored bytes when seal fails and never overwrites when open throws or returns null (key gone)", async () => {
    const storage = createMemoryKeyValueStore();
    const vault = createReversibleTestVault();
    const p = createVaultDraftPersistence({ storage, vault });
    await p.save(baseInput(null));
    const rawBefore = Object.values((storage as { dump(): Record<string, string> }).dump())[0];

    vault.failNextSeal(new Error("keystore write failed"));
    await expect(p.save(baseInput(1, { text: "changed" }))).rejects.toBeDefined();
    expect(Object.values((storage as { dump(): Record<string, string> }).dump())[0]).toBe(rawBefore);

    vault.failNextOpen(new Error("keychain locked"));
    await expect(p.load("owner-a", "f1")).rejects.toBeDefined();
    vault.failNextOpen(new Error("keychain locked"));
    await expect(p.save(baseInput(1, { text: "must not overwrite" }))).rejects.toBeDefined();
    expect(Object.values((storage as { dump(): Record<string, string> }).dump())[0]).toBe(rawBefore);

    vault.forgetKey(); // open now returns null on existing sealed data
    await expect(p.load("owner-a", "f1")).rejects.toMatchObject({ code: "SMART_FORMS_VAULT_UNREADABLE" });
    await expect(p.save(baseInput(1, { text: "must not overwrite" }))).rejects.toMatchObject({ code: "SMART_FORMS_VAULT_UNREADABLE" });
    expect(Object.values((storage as { dump(): Record<string, string> }).dump())[0]).toBe(rawBefore);
  });

  it("refuses to overwrite corrupt stored JSON inside a valid seal", async () => {
    const storage = createMemoryKeyValueStore();
    const vault = createReversibleTestVault();
    await storage.set("kiorly-smart-forms-drafts-v1", await vault.seal("{corrupt json"));
    const p = createVaultDraftPersistence({ storage, vault });
    await expect(p.load("owner-a", "f1")).rejects.toMatchObject({ code: "SMART_FORMS_VAULT_UNREADABLE" });
    await expect(p.save(baseInput(null))).rejects.toMatchObject({ code: "SMART_FORMS_VAULT_UNREADABLE" });
  });

  it("enforces compare-and-set revisions, preserves idempotencyKey and createdAtMs across updates", async () => {
    const p = createVaultDraftPersistence({ storage: createMemoryKeyValueStore(), vault: createReversibleTestVault() });
    const d1 = await p.save(baseInput(null, { text: "v1" }, 100));
    expect(d1.revision).toBe(1);
    expect(d1.createdAtMs).toBe(100);
    const d2 = await p.save(baseInput(1, { text: "v2" }, 200));
    expect(d2.revision).toBe(2);
    expect(d2.createdAtMs).toBe(100);
    expect(d2.idempotencyKey).toBe("idem-stable-1");
    await expect(p.save(baseInput(1, { text: "stale" }, 300))).rejects.toMatchObject({ code: "SMART_FORMS_CONFLICT" });
    await expect(p.save(baseInput(null, { text: "create over existing" }, 300))).rejects.toMatchObject({ code: "SMART_FORMS_CONFLICT" });
    expect((await p.load("owner-a", "f1"))?.values).toEqual({ text: "v2" });
  });

  it("serializes concurrent saves on one shared adapter so only one CAS winner succeeds", async () => {
    const p = createVaultDraftPersistence({ storage: createMemoryKeyValueStore(), vault: createReversibleTestVault() });
    const results = await Promise.allSettled([p.save(baseInput(null, { text: "one" })), p.save(baseInput(null, { text: "two" }))]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = rejected[0]!.status === "rejected" ? (rejected[0] as PromiseRejectedResult).reason : null;
    expect(isSmartFormsError(reason)).toBe(true);
    expect((reason as SmartFormsError).code).toBe("SMART_FORMS_CONFLICT");
  });

  it("remove is idempotent and skips storage writes when nothing matched; returned values are isolated copies", async () => {
    const storage = createMemoryKeyValueStore();
    let setCount = 0;
    const countingStorage = { get: storage.get, set: async (k: string, v: string) => { setCount++; return storage.set(k, v); }, remove: storage.remove };
    const p = createVaultDraftPersistence({ storage: countingStorage, vault: createReversibleTestVault() });
    expect(await p.remove("owner-a", "f1")).toBe(false);
    expect(setCount).toBe(0);
    const d = await p.save(baseInput(null, { nested: { n: 1 } }));
    setCount = 0;
    (d.values as { nested: { n: number } }).nested.n = 999;
    expect((await p.load("owner-a", "f1"))?.values).toEqual({ nested: { n: 1 } }); // defensive copy returned
    expect(await p.remove("owner-a", "f1")).toBe(true);
    expect(setCount).toBe(1);
    setCount = 0;
    expect(await p.remove("owner-a", "f1")).toBe(false);
    expect(setCount).toBe(0);
  });

  it("custom storageKey prefix is honored and memory manual clock is monotonic", async () => {
    const storage = createMemoryKeyValueStore();
    const p = createVaultDraftPersistence({ storage, vault: createReversibleTestVault(), storageKey: "custom-sf-key" });
    await p.save(baseInput(null));
    expect(await storage.get("custom-sf-key")).not.toBeNull();
    const clock = createManualClock(50);
    expect(clock.now()).toBe(50);
    clock.advance(25);
    expect(clock.now()).toBe(75);
    void SmartFormsError;
  });
});
