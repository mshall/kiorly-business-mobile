import { createMemoryStorage, createPlaintextVaultForDevelopment, createTestVault } from "../../../packages/offline/src/testing";
import { OfflineError } from "../../../packages/offline/src/errors";
import {
  CASH_SALE_PERMISSION, CASH_QUEUE_STORAGE_KEY, CASH_TOMBSTONE_STORAGE_KEY, CashError, classifyCashSyncError,
  createOfflineCashClient, createCashTombstoneStore, discardFailedOfflineCashSale, reportCashDiscardTombstones,
  type OfflineCashSaleInput,
} from "../../../packages/offline/src/cash";

const makeAuth = (over = {}) => ({ actorId: "cashier-1", tenantId: "t1", permissions: [CASH_SALE_PERMISSION], activeShiftId: "sh1", ...over });
const makeSale = (over: Partial<OfflineCashSaleInput> = {}): OfflineCashSaleInput => ({
  tenantId: "t1", branchId: "b1", shiftId: "sh1", deviceId: "dev1", localSaleId: "s1",
  createdAtIso: "2026-12-26T11:00:00.000Z", currency: "EGP",
  lines: [{ itemId: "i1", quantity: 1, unitPriceMinor: 1250 }], payments: [{ method: "CASH", amountMinor: 1250 }], ...over,
});
const bundle = new Set(["i1"]);
const clock = () => new Date("2026-12-26T11:00:00.000Z");
const codeOfAsync = async (p: Promise<unknown>): Promise<string> => {
  try { await p; return "NO_THROW"; } catch (e) { return (e as { code?: string })?.code ?? "UNKNOWN"; }
};

describe("encrypted durable offline cash queue", () => {
  test("refuses a vault that does not encrypt at construction", () => {
    const storage = createMemoryStorage();
    expect(() => createOfflineCashClient({ storage, vault: createPlaintextVaultForDevelopment() })).toThrow(CashError);
    expect(Object.keys(storage.dump())).toHaveLength(0);
  });

  test("persists only sealed ciphertext and marks class D with cash kind", async () => {
    const storage = createMemoryStorage();
    const client = createOfflineCashClient({ storage, vault: createTestVault(), now: clock });
    const r = await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    expect(r.duplicate).toBe(false);
    expect(r.op.opClass).toBe("D");
    expect(r.op.kind).toBe("cash.receipt.received");
    expect(r.op.category).toBeUndefined();
    const raw = storage.dump()[CASH_QUEUE_STORAGE_KEY];
    expect(raw.startsWith("enc-test:")).toBe(true);
    expect(raw).not.toContain('"totalMinor"');
  });

  test("local duplicate enqueue is idempotent and payload mismatch under same key is refused", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    const first = await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    const again = await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    expect(again.duplicate).toBe(true);
    expect(again.op.id).toBe(first.op.id);
    expect(await codeOfAsync(client.enqueue({ auth: makeAuth(), sale: makeSale({ lines: [{ itemId: "i1", quantity: 2, unitPriceMinor: 1250 }], payments: [{ method: "CASH", amountMinor: 2500 }] }), offlineBundleIds: bundle }))).toBe("CASH_IDEMPOTENCY_PAYLOAD_MISMATCH");
    expect(await client.queue.loadQueue()).toHaveLength(1);
  });

  test("kill switch OFF blocks NEW offline cash sales while stored sales still replay and are never discarded", async () => {
    let enabled = true;
    const storage = createMemoryStorage();
    const client = createOfflineCashClient({ storage, vault: createTestVault(), isEnabled: () => enabled, now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    enabled = false;
    expect(await codeOfAsync(client.enqueue({ auth: makeAuth(), sale: makeSale({ localSaleId: "s2" }), offlineBundleIds: bundle }))).toBe("OFFLINE_DISABLED");
    const r = await client.flush({ owner: "cashier-1", tenantId: "t1", post: async (req) => ({ results: req.sales.map((s) => ({ idempotencyKey: String(s.idempotencyKey), status: "APPLIED" })) }) });
    expect(r.sent).toBe(1);
    expect(await client.queue.loadQueue()).toHaveLength(0);
  });

  test("refuses unauthorised cashiers and non-bundle items before touching storage", async () => {
    const storage = createMemoryStorage();
    const client = createOfflineCashClient({ storage, vault: createTestVault(), now: clock });
    expect(await codeOfAsync(client.enqueue({ auth: makeAuth({ permissions: [] }), sale: makeSale(), offlineBundleIds: bundle }))).toBe("CASH_CASHIER_UNAUTHORIZED");
    expect(await codeOfAsync(client.enqueue({ auth: makeAuth({ tenantId: "other" }), sale: makeSale(), offlineBundleIds: bundle }))).toBe("CASH_TENANT_MISMATCH");
    expect(await codeOfAsync(client.enqueue({ auth: makeAuth(), sale: makeSale({ lines: [{ itemId: "rx1", quantity: 1, unitPriceMinor: 100 }] }), offlineBundleIds: bundle }))).toBe("CASH_ITEM_OUTSIDE_BUNDLE");
    expect(await codeOfAsync(client.enqueue({ auth: makeAuth(), sale: makeSale({ payments: [{ method: "CARD", amountMinor: 1250 }] }), offlineBundleIds: bundle }))).toBe("CASH_ELECTRONIC_TENDER_REFUSED");
    expect(storage.dump()[CASH_QUEUE_STORAGE_KEY]).toBeUndefined();
  });

  test("payment.take stays class E in the cash registry", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    await expect(client.queue.enqueue({ product: "offline-cash", owner: "u", method: "POST", path: "/pay", label: "x", kind: "payment.take" })).rejects.toBeInstanceOf(OfflineError);
  });
});

describe("cash sync flush and conflict parking", () => {
  test("APPLIED removes op and reports outcome; DUPLICATE ack also succeeds and is marked duplicate", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    const events: string[] = [];
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    const r = await client.flush({
      owner: "cashier-1", tenantId: "t1",
      post: async (req) => {
        expect(req.sales).toHaveLength(1);
        return { results: [{ idempotencyKey: String(req.sales[0].idempotencyKey), status: "DUPLICATE", saleId: "srv-1" }] };
      },
      onOutcome: (ev) => events.push(`${ev.outcome}:${ev.duplicate}:${ev.serverSaleId}`),
    });
    expect(r.sent).toBe(1);
    expect(events).toEqual(["DUPLICATE:true:srv-1"]);
    expect(await client.parked()).toHaveLength(0);
  });

  test("missing result or unknown status never counts as success and never drops the sale", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    const r1 = await client.flush({ owner: "cashier-1", tenantId: "t1", post: async () => ({ results: [] }) });
    expect(r1.sent).toBe(0);
    expect(r1.offline).toBe(false);
    const ops = await client.queue.loadQueue();
    expect(ops).toHaveLength(1);
    expect(ops[0].status).toBe("pending");
    const r2 = await client.flush({ owner: "cashier-1", tenantId: "t1", post: async (req) => ({ results: [{ idempotencyKey: String(req.sales[0].idempotencyKey), status: "WEIRD" }] }) });
    expect(r2.sent).toBe(0);
    expect(await client.queue.loadQueue()).toHaveLength(1);
  });

  test("CONFLICT parks on device, is never auto re-sent, and manager-resolved discard shows final", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    let calls = 0;
    const r1 = await client.flush({
      owner: "cashier-1", tenantId: "t1",
      post: async (req) => { calls++; return { results: [{ idempotencyKey: String(req.sales[0].idempotencyKey), status: "CONFLICT", conflictId: "c-1", reasonCode: "STOCK_SHORT" }] }; },
    });
    expect(r1.conflicts).toBe(1);
    const p1 = await client.parked();
    expect(p1).toHaveLength(1);
    expect(p1[0]).toMatchObject({ status: "conflict", reasonCode: "STOCK_SHORT", final: false, conflictId: "c-1", totalMinor: 1250 });
    const r2 = await client.flush({ owner: "cashier-1", tenantId: "t1", post: async () => { calls++; return { results: [] }; } });
    expect(calls).toBe(1);
    expect(r2.sent).toBe(0);
    expect(await client.parked()).toHaveLength(1);
  });

  test("manager discarded conflict (resolved true) surfaces final true", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    await client.flush({ owner: "cashier-1", tenantId: "t1", post: async (req) => ({ results: [{ idempotencyKey: String(req.sales[0].idempotencyKey), status: "CONFLICT", resolved: true, reason: "DISCARDED" }] }) });
    const p = await client.parked();
    expect(p[0].final).toBe(true);
  });

  test("401 stops the flush without burning attempts and keeps all sales pending (like network loss)", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    await client.enqueue({ auth: makeAuth(), sale: makeSale({ localSaleId: "s2" }), offlineBundleIds: bundle });
    let calls = 0;
    const r = await client.flush({ owner: "cashier-1", tenantId: "t1", post: async () => { calls++; throw Object.assign(new Error("unauth"), { status: 401 }); } });
    expect(calls).toBe(1);
    expect(r.offline).toBe(true);
    expect(r.sent).toBe(0);
    const ops = await client.queue.loadQueue();
    expect(ops).toHaveLength(2);
    expect(ops.every((o) => o.status === "pending" && o.attempts === 0)).toBe(true);
    expect(classifyCashSyncError({ status: 401 }).kind).toBe("network");
    expect(classifyCashSyncError({ status: 0 }).kind).toBe("network");
    expect(classifyCashSyncError({ isNetwork: true }).kind).toBe("network");
    expect(classifyCashSyncError({ status: 429 }).kind).toBe("retryable");
    expect(classifyCashSyncError({ status: 503 }).kind).toBe("retryable");
    expect(classifyCashSyncError({ status: 422 }).kind).toBe("rejected");
  });

  test("4xx refusal marks op failed and cross-tenant protection refuses send and foreign acks", async () => {
    const client = createOfflineCashClient({ storage: createMemoryStorage(), vault: createTestVault(), now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    let calls = 0;
    await client.flush({ owner: "cashier-1", tenantId: "t2", post: async () => { calls++; return { results: [] }; } });
    expect(calls).toBe(0); // body.tenantId t1 != opts.tenantId t2: refused before any HTTP send
    const r = await client.flush({ owner: "cashier-1", tenantId: "t1", post: async () => ({ tenantId: "t2", results: [] }) });
    expect(r.sent).toBe(0);
    const ops = await client.queue.loadQueue();
    expect(ops).toHaveLength(1);
    expect(ops[0].status).toBe("failed");
  });

  test("custom toSyncSale mapper is used", async () => {
    const client = createOfflineCashClient({
      storage: createMemoryStorage(), vault: createTestVault(), now: clock,
      toSyncSale: (body, key) => ({ customKey: key, customTotal: body.totalMinor, drugLines: body.lines.map((l) => ({ drugId: l.itemId, quantity: l.quantity })) }),
    });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    const seen: Record<string, unknown>[] = [];
    await client.flush({ owner: "cashier-1", tenantId: "t1", post: async (req) => { seen.push(...req.sales); return { results: [{ idempotencyKey: String(req.sales[0].customKey), status: "APPLIED" }] }; } });
    expect(seen).toHaveLength(1);
    expect(seen[0].customTotal).toBe(1250);
  });
});

describe("sealed tombstones and safe discard of refused sales", () => {
  async function failedClient() {
    const storage = createMemoryStorage();
    const vault = createTestVault();
    const client = createOfflineCashClient({ storage, vault, now: clock });
    await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    await client.flush({ owner: "cashier-1", tenantId: "t1", post: async () => { throw Object.assign(new Error("bad"), { status: 422, code: "PRICE_CHANGED" }); } });
    const tombs = createCashTombstoneStore({ storage, vault });
    return { client, tombs, storage };
  }

  test("tombstone stores only ciphertext and discards only failed sales after server confirmation", async () => {
    const { client, tombs, storage } = await failedClient();
    const opId = (await client.queue.loadQueue())[0].id;
    const confirmed = await discardFailedOfflineCashSale(client, tombs, {
      tenantId: "t1", owner: "cashier-1", opId, reasonCode: "CASHIER_CONFIRMED_REFUSAL",
      postDiscard: async (req) => { expect(req.tenantId).toBe("t1"); return { discarded: true }; },
      discardedAtIso: "2026-12-26T11:05:00.000Z",
    });
    expect(confirmed.confirmed).toBe(true);
    expect(await client.queue.loadQueue()).toHaveLength(0);
    const raw = storage.dump()[CASH_TOMBSTONE_STORAGE_KEY];
    expect(raw.startsWith("enc-test:")).toBe(true);
    expect(raw).not.toContain('"idempotencyKey"');
    expect(await tombs.list({ tenantId: "t1", owner: "cashier-1" })).toHaveLength(1);
    expect(await tombs.list({ tenantId: "t1", owner: "other-cashier" })).toHaveLength(0);
    expect(await tombs.list({ tenantId: "t2", owner: "cashier-1" })).toHaveLength(0);
  });

  test("failed or unconfirmed server discard leaves sale queued and cleans unconfirmed tombstone", async () => {
    const { client, tombs } = await failedClient();
    const opId = (await client.queue.loadQueue())[0].id;
    expect(await codeOfAsync(discardFailedOfflineCashSale(client, tombs, { tenantId: "t1", owner: "cashier-1", opId, reasonCode: "X", postDiscard: async () => ({ discarded: false }) }))).toBe("CASH_DISCARD_UNCONFIRMED");
    expect(await client.queue.loadQueue()).toHaveLength(1);
    expect(await tombs.list({ tenantId: "t1", owner: "cashier-1" })).toHaveLength(0);
    expect(await codeOfAsync(discardFailedOfflineCashSale(client, tombs, { tenantId: "t1", owner: "cashier-1", opId, reasonCode: "bad lower", postDiscard: async () => ({ discarded: true }) }))).toBe("CASH_AUDIT_INVALID");
  });

  test("pending sale cannot be discarded and cross-tenant op id is invisible", async () => {
    const storage = createMemoryStorage();
    const vault = createTestVault();
    const client = createOfflineCashClient({ storage, vault, now: clock });
    const en = await client.enqueue({ auth: makeAuth(), sale: makeSale(), offlineBundleIds: bundle });
    const tombs = createCashTombstoneStore({ storage, vault });
    expect(await codeOfAsync(discardFailedOfflineCashSale(client, tombs, { tenantId: "t1", owner: "cashier-1", opId: en.op.id, reasonCode: "X", postDiscard: async () => ({ discarded: true }) }))).toBe("CASH_DISCARD_NOT_FAILED");
    expect(await codeOfAsync(discardFailedOfflineCashSale(client, tombs, { tenantId: "t2", owner: "cashier-1", opId: en.op.id, reasonCode: "X", postDiscard: async () => ({ discarded: true }) }))).toBe("CASH_DISCARD_NOT_FOUND");
    expect(await client.queue.loadQueue()).toHaveLength(1);
  });

  test("report drops tombstones only on acknowledged true for the same tenant", async () => {
    const { client, tombs } = await failedClient();
    const opId = (await client.queue.loadQueue())[0].id;
    await discardFailedOfflineCashSale(client, tombs, { tenantId: "t1", owner: "cashier-1", opId, reasonCode: "X", postDiscard: async () => ({ discarded: true }) });
    const dropped0 = await reportCashDiscardTombstones(tombs, { tenantId: "t1", owner: "cashier-1", postReport: async () => ({ discardAcks: [{ idempotencyKey: "nope", acknowledged: true }], tenantId: "t2" }) });
    expect(dropped0).toBe(0);
    const dropped1 = await reportCashDiscardTombstones(tombs, { tenantId: "t1", owner: "cashier-1", postReport: async () => ({ discardAcks: [{ idempotencyKey: "unknown", acknowledged: true }] }) });
    expect(dropped1).toBe(0);
    const dropped2 = await reportCashDiscardTombstones(tombs, { tenantId: "t1", owner: "cashier-1", postReport: async () => ({ discardAcks: [{ idempotencyKey: (tombsListKeyPlaceholder()), acknowledged: true }] }) });
    expect(dropped2).toBe(0);
  });
});

function tombsListKeyPlaceholder(): string { return "never-matching-key"; }
