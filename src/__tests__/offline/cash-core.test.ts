import {
  CASH_MOVEMENT_KIND, CASH_OFFLINE_FLAG_KEY, CASH_SALE_PERMISSION, CASH_STRING_REVIEW, STATUTORY_WORDING_STATUS,
  CashError, addMinor, assertMinorInt, authorizeOfflineCashSale, buildCashIdempotencyKey, cashOfflineFlagOn,
  evaluateOfflineCashSale, formatMinorUnits, parseDecimalMinor, sumMinor,
  planOfflineCashInventoryDeltas, applyLocalInventoryDeltas, resolveServerInventoryConflict,
  type CashierAuthContext, type OfflineCashSaleInput, type StockPosition,
} from "../../../packages/offline/src/cash";
import { OFFLINE_FLAG_KEY } from "../../../packages/offline/src";

const sale = (over: Partial<OfflineCashSaleInput> = {}): OfflineCashSaleInput => ({
  tenantId: "tenant-1",
  branchId: "branch-1",
  shiftId: "shift-1",
  deviceId: "device-1",
  localSaleId: "local-1",
  createdAtIso: "2026-12-26T10:00:00.000Z",
  currency: "EGP",
  lines: [{ itemId: "item-a", quantity: 2, unitPriceMinor: 575 }],
  payments: [{ method: "CASH", amountMinor: 1200 }],
  ...over,
});
const auth = (over: Partial<CashierAuthContext> = {}): CashierAuthContext => ({
  actorId: "cashier-1",
  tenantId: "tenant-1",
  permissions: [CASH_SALE_PERMISSION],
  activeShiftId: "shift-1",
  ...over,
});
const bundle = new Set(["item-a", "item-b"]);
const codeOf = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return e instanceof CashError ? e.code : `OTHER:${String(e)}`; }
  return "NO_THROW";
};

describe("cash money helpers", () => {
  test("exact decimal to minor units without float rounding", () => {
    expect(parseDecimalMinor("1.15")).toBe(115);
    expect(parseDecimalMinor("0.29")).toBe(29);
    expect(parseDecimalMinor("12.05")).toBe(1205);
    expect(parseDecimalMinor("10")).toBe(1000);
    expect(parseDecimalMinor("0")).toBe(0);
    expect(formatMinorUnits(0)).toBe("0.00");
    expect(formatMinorUnits(5)).toBe("0.05");
    expect(formatMinorUnits(-115)).toBe("-1.15");
    expect(formatMinorUnits(1200)).toBe("12.00");
  });
  test("malformed decimals rejected", () => {
    for (const bad of ["-1.00", "+2", ".5", "1.", "1.234", "1e3", "001.20", "", "abc", "Infinity"]) {
      expect(codeOf(() => parseDecimalMinor(bad))).toBe("CASH_AMOUNT_INVALID");
    }
  });
  test("safe integer arithmetic guards overflow and non-integers", () => {
    expect(sumMinor([1, 2, 3])).toBe(6);
    expect(() => addMinor(Number.MAX_SAFE_INTEGER, 1)).toThrow(CashError);
    expect(codeOf(() => assertMinorInt(10.5))).toBe("CASH_AMOUNT_INVALID");
    expect(codeOf(() => assertMinorInt(0, false))).toBe("CASH_AMOUNT_INVALID");
    expect(assertMinorInt(0)).toBe(0);
  });
});

describe("offline cash flag and identity", () => {
  test("uses the shared kuxf.offline key and existing flag semantics (absent = ON, only false = OFF)", () => {
    expect(CASH_OFFLINE_FLAG_KEY).toBe(OFFLINE_FLAG_KEY);
    expect(cashOfflineFlagOn(undefined)).toBe(true);
    expect(cashOfflineFlagOn({})).toBe(true);
    expect(cashOfflineFlagOn({ [OFFLINE_FLAG_KEY]: true })).toBe(true);
    expect(cashOfflineFlagOn({ [OFFLINE_FLAG_KEY]: false })).toBe(false);
    expect(CASH_MOVEMENT_KIND).toBe("CASH_RECEIVED");
    expect(CASH_STRING_REVIEW).toBe("MACHINE_DRAFT");
  });
  test("idempotency key is deterministic, tenant-scoped and delimiter-collision safe", () => {
    const base = { tenantId: "t", deviceId: "d", localSaleId: "l" };
    expect(buildCashIdempotencyKey(base)).toBe(buildCashIdempotencyKey({ ...base }));
    expect(buildCashIdempotencyKey({ ...base, tenantId: "t1" })).not.toBe(buildCashIdempotencyKey(base));
    expect(buildCashIdempotencyKey({ tenantId: "a|b", deviceId: "c", localSaleId: "d" })).not.toBe(buildCashIdempotencyKey({ tenantId: "a", deviceId: "b|c", localSaleId: "d" }));
    expect(codeOf(() => buildCashIdempotencyKey({ tenantId: "", deviceId: "d", localSaleId: "l" }))).toBe("CASH_ID_INVALID");
  });
});

describe("cashier authorisation", () => {
  test("authorised cashier with pos.sell and matching active shift passes", () => {
    expect(authorizeOfflineCashSale(auth(), sale())).toBe(true);
  });
  test("tenant mismatch refused", () => {
    expect(codeOf(() => authorizeOfflineCashSale(auth({ tenantId: "other" }), sale()))).toBe("CASH_TENANT_MISMATCH");
  });
  test("missing permission, closed shift or wrong shift refused", () => {
    expect(codeOf(() => authorizeOfflineCashSale(auth({ permissions: [] }), sale()))).toBe("CASH_CASHIER_UNAUTHORIZED");
    expect(codeOf(() => authorizeOfflineCashSale(auth({ permissions: ["pos.refund_approve"] }), sale()))).toBe("CASH_CASHIER_UNAUTHORIZED");
    expect(codeOf(() => authorizeOfflineCashSale(auth({ activeShiftId: null }), sale()))).toBe("CASH_CASHIER_UNAUTHORIZED");
    expect(codeOf(() => authorizeOfflineCashSale(auth({ activeShiftId: "shift-2" }), sale()))).toBe("CASH_CASHIER_UNAUTHORIZED");
    expect(codeOf(() => authorizeOfflineCashSale(auth({ actorId: "" }), sale()))).toBe("CASH_ID_INVALID");
  });
});

describe("provisional cash receipt and tender rules", () => {
  test("computes change and physical cash retained, frozen, with statutory wording left separate", () => {
    const r = evaluateOfflineCashSale(sale(), bundle);
    expect(r.totalMinor).toBe(1150);
    expect(r.tenderedMinor).toBe(1200);
    expect(r.changeDueMinor).toBe(50);
    expect(r.cashRetainedMinor).toBe(1150);
    expect(r.kind).toBe("CASH_RECEIVED");
    expect(r.provisional).toBe(true);
    expect(r.status).toBe("PROVISIONAL_OFFLINE");
    expect(r.statutoryWording).toBeNull();
    expect(r.statutoryWordingStatus).toBe(STATUTORY_WORDING_STATUS);
    expect(Object.isFrozen(r)).toBe(true);
  });
  test("every non-CASH tender refused offline as electronic money", () => {
    for (const method of ["CARD", "WALLET", "WALLET_DEBIT", "INSTAPAY", "FAWRY", "STORE_CREDIT", "INSURANCE", "cash", ""]) {
      expect(codeOf(() => evaluateOfflineCashSale(sale({ payments: [{ method, amountMinor: 1200 }] }), bundle))).toBe("CASH_ELECTRONIC_TENDER_REFUSED");
    }
    expect(codeOf(() => evaluateOfflineCashSale(sale({ payments: [{ method: "CASH", amountMinor: 1200 }, { method: "CARD", amountMinor: 50 }] }), bundle))).toBe("CASH_ELECTRONIC_TENDER_REFUSED");
  });
  test("non CASH_RECEIVED movement kinds refused (no offline payout, refund or electronic authorisation)", () => {
    for (const kind of ["PAYOUT", "REFUND", "ELECTRONIC_REFUND", "CARD_AUTHORISATION", "WALLET_DEBIT"]) {
      expect(codeOf(() => evaluateOfflineCashSale(sale({ movementKind: kind }), bundle))).toBe("CASH_MOVEMENT_NOT_RECEIPT");
    }
  });
  test("items outside offline bundle refused (dispensing protection)", () => {
    expect(codeOf(() => evaluateOfflineCashSale(sale({ lines: [{ itemId: "rx-item", quantity: 1, unitPriceMinor: 500 }] }), bundle))).toBe("CASH_ITEM_OUTSIDE_BUNDLE");
  });
  test("quantity, total, tender sufficiency and currency validated", () => {
    expect(codeOf(() => evaluateOfflineCashSale(sale({ lines: [{ itemId: "item-a", quantity: 0.5, unitPriceMinor: 500 }] }), bundle))).toBe("CASH_AMOUNT_INVALID");
    expect(codeOf(() => evaluateOfflineCashSale(sale({ lines: [{ itemId: "item-a", quantity: -1, unitPriceMinor: 500 }] }), bundle))).toBe("CASH_AMOUNT_INVALID");
    expect(codeOf(() => evaluateOfflineCashSale(sale({ lines: [{ itemId: "item-a", quantity: 1, unitPriceMinor: 0 }] }), bundle))).toBe("CASH_AMOUNT_INVALID");
    expect(codeOf(() => evaluateOfflineCashSale(sale({ payments: [{ method: "CASH", amountMinor: 1000 }] }), bundle))).toBe("CASH_AMOUNT_MISMATCH");
    expect(codeOf(() => evaluateOfflineCashSale(sale({ currency: "egp" }), bundle))).toBe("CASH_CURRENCY_INVALID");
    expect(codeOf(() => evaluateOfflineCashSale(sale({ lines: [] }), bundle))).toBe("CASH_LINE_INVALID");
    expect(codeOf(() => evaluateOfflineCashSale(sale({ payments: [] }), bundle))).toBe("CASH_AMOUNT_MISMATCH");
  });
});

describe("local inventory updates and conflict resolution", () => {
  const positions: StockPosition[] = [
    { itemId: "item-b", availableQty: 3, revision: "r3" },
    { itemId: "item-a", availableQty: 10, revision: "r10" },
  ];
  test("plans sorted aggregated negative deltas by base revision without mutating input", () => {
    const before = JSON.stringify(positions);
    const deltas = planOfflineCashInventoryDeltas(
      { localSaleId: "l1", idempotencyKey: "k1", lines: [{ itemId: "item-b", quantity: 1, unitPriceMinor: 100 }, { itemId: "item-a", quantity: 2, unitPriceMinor: 100 }, { itemId: "item-b", quantity: 2, unitPriceMinor: 100 }] },
      positions,
    );
    expect(deltas.map((d) => d.itemId)).toEqual(["item-a", "item-b"]);
    expect(deltas.map((d) => d.deltaQty)).toEqual([-2, -3]);
    expect(deltas[0].baseRevision).toBe("r10");
    expect(JSON.stringify(positions)).toBe(before);
    const applied = applyLocalInventoryDeltas(positions, deltas, "r-local-2");
    expect(applied.map((p) => p.availableQty)).toEqual([0, 8]);
    expect(applied.map((p) => p.revision)).toEqual(["r-local-2", "r-local-2"]);
    expect(JSON.stringify(positions)).toBe(before);
  });
  test("stock revision conflict and insufficient stock refused by default", () => {
    expect(codeOf(() => planOfflineCashInventoryDeltas({ localSaleId: "l", idempotencyKey: "k", lines: [{ itemId: "item-a", quantity: 1, unitPriceMinor: 1, baseStockRevision: "old" }] }, positions))).toBe("CASH_STOCK_REVISION_CONFLICT");
    expect(codeOf(() => planOfflineCashInventoryDeltas({ localSaleId: "l", idempotencyKey: "k", lines: [{ itemId: "item-b", quantity: 4, unitPriceMinor: 1 }] }, positions))).toBe("CASH_STOCK_INSUFFICIENT");
    const ok = planOfflineCashInventoryDeltas({ localSaleId: "l", idempotencyKey: "k", lines: [{ itemId: "item-b", quantity: 4, unitPriceMinor: 1 }] }, positions, { allowNegativeProjection: true });
    expect(ok[0].deltaQty).toBe(-4);
    expect(codeOf(() => planOfflineCashInventoryDeltas({ localSaleId: "l", idempotencyKey: "k", lines: [{ itemId: "missing", quantity: 1, unitPriceMinor: 1 }] }, positions))).toBe("CASH_STOCK_REVISION_CONFLICT");
  });
  test("server conflict parks unless explicit manager approver and non-negative resulting stock", () => {
    const base = { itemId: "item-a", serverAvailableQty: 5, requestedDeltaQty: -2, serverRevision: "srv-9", localSaleId: "l", idempotencyKey: "k" };
    expect(resolveServerInventoryConflict(base).action).toBe("PARK_FOR_MANAGER");
    const mgr = resolveServerInventoryConflict({ ...base, managerApproverId: "mgr-1" });
    expect(mgr.action).toBe("REBASE_WITH_MANAGER_APPROVAL");
    if (mgr.action === "REBASE_WITH_MANAGER_APPROVAL") expect(mgr.delta.baseRevision).toBe("srv-9");
    const short = resolveServerInventoryConflict({ ...base, serverAvailableQty: 1, requestedDeltaQty: -2, managerApproverId: "mgr-1" });
    expect(short).toEqual({ action: "PARK_FOR_MANAGER", reasonCode: "INSUFFICIENT_STOCK" });
    expect(codeOf(() => resolveServerInventoryConflict({ ...base, requestedDeltaQty: 2 }))).toBe("CASH_LINE_INVALID");
  });
});
