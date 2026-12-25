import { CashError } from "./errors";
import { assertMinorInt, sumMinor } from "./money";
import { CASH_MOVEMENT_KIND, CASH_OFFLINE_FLAG_KEY, CASH_SALE_PERMISSION, STATUTORY_WORDING_STATUS, type CashierAuthContext, type OfflineCashSaleInput, type ProvisionalCashReceipt } from "./types";

const enc = (s: string): string => encodeURIComponent(s);

export function cashOfflineFlagOn(flags: Record<string, boolean | undefined> | undefined): boolean {
  return flags?.[CASH_OFFLINE_FLAG_KEY] !== false;
}

export function buildCashIdempotencyKey(sale: Pick<OfflineCashSaleInput, "tenantId" | "deviceId" | "localSaleId">): string {
  if (!sale.tenantId || !sale.deviceId || !sale.localSaleId) throw new CashError("CASH_ID_INVALID");
  return `cash|${enc(sale.tenantId)}|${enc(sale.deviceId)}|${enc(sale.localSaleId)}`;
}

export function authorizeOfflineCashSale(auth: CashierAuthContext, sale: OfflineCashSaleInput): true {
  if (!auth.actorId || !sale.tenantId || !sale.branchId || !sale.shiftId || !sale.deviceId || !sale.localSaleId) throw new CashError("CASH_ID_INVALID");
  if (auth.tenantId !== sale.tenantId) throw new CashError("CASH_TENANT_MISMATCH");
  if (!auth.permissions.includes(CASH_SALE_PERMISSION) || auth.activeShiftId === null || auth.activeShiftId !== sale.shiftId) {
    throw new CashError("CASH_CASHIER_UNAUTHORIZED");
  }
  return true;
}

export function evaluateOfflineCashSale(sale: OfflineCashSaleInput, offlineBundleIds: ReadonlySet<string>, idempotencyKey = buildCashIdempotencyKey(sale)): ProvisionalCashReceipt {
  if (!sale.tenantId || !sale.branchId || !sale.shiftId || !sale.deviceId || !sale.localSaleId) throw new CashError("CASH_ID_INVALID");
  if (!sale.createdAtIso || Number.isNaN(Date.parse(sale.createdAtIso))) throw new CashError("CASH_ID_INVALID");
  if (!/^[A-Z]{3}$/.test(sale.currency)) throw new CashError("CASH_CURRENCY_INVALID");
  if (sale.movementKind !== undefined && sale.movementKind !== CASH_MOVEMENT_KIND) throw new CashError("CASH_MOVEMENT_NOT_RECEIPT");
  if (!Array.isArray(sale.lines) || sale.lines.length === 0) throw new CashError("CASH_LINE_INVALID");
  if (!Array.isArray(sale.payments) || sale.payments.length === 0) throw new CashError("CASH_AMOUNT_MISMATCH");

  let totalMinor = 0;
  for (const line of sale.lines) {
    if (!line.itemId || !offlineBundleIds.has(line.itemId)) throw new CashError("CASH_ITEM_OUTSIDE_BUNDLE");
    assertMinorInt(line.quantity, false);
    assertMinorInt(line.unitPriceMinor);
    totalMinor += line.quantity * line.unitPriceMinor;
    assertMinorInt(totalMinor);
  }
  if (totalMinor <= 0) throw new CashError("CASH_AMOUNT_INVALID");

  let tenderedMinor = 0;
  for (const p of sale.payments) {
    if (p.method !== "CASH") throw new CashError("CASH_ELECTRONIC_TENDER_REFUSED");
    assertMinorInt(p.amountMinor);
    tenderedMinor += p.amountMinor;
    assertMinorInt(tenderedMinor);
  }
  if (tenderedMinor < totalMinor) throw new CashError("CASH_AMOUNT_MISMATCH");

  const changeDueMinor = tenderedMinor - totalMinor;
  const receiptRef = `PCR-${sale.deviceId.length}-${sale.deviceId}-${sale.localSaleId}`;
  return Object.freeze({
    receiptRef,
    kind: CASH_MOVEMENT_KIND,
    provisional: true,
    status: "PROVISIONAL_OFFLINE",
    tenantId: sale.tenantId,
    branchId: sale.branchId,
    shiftId: sale.shiftId,
    localSaleId: sale.localSaleId,
    idempotencyKey,
    currency: sale.currency,
    totalMinor,
    tenderedMinor,
    changeDueMinor,
    cashRetainedMinor: totalMinor,
    createdAtIso: sale.createdAtIso,
    statutoryWording: null,
    statutoryWordingStatus: STATUTORY_WORDING_STATUS,
  });
}

export { sumMinor };
