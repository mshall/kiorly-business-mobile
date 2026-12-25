import type { OfflineMessageKey } from "../errors";

export type CashErrorCode =
  | "CASH_AMOUNT_INVALID"
  | "CASH_AMOUNT_MISMATCH"
  | "CASH_CURRENCY_INVALID"
  | "CASH_MOVEMENT_NOT_RECEIPT"
  | "CASH_ELECTRONIC_TENDER_REFUSED"
  | "CASH_ITEM_OUTSIDE_BUNDLE"
  | "CASH_LINE_INVALID"
  | "CASH_ID_INVALID"
  | "CASH_CASHIER_UNAUTHORIZED"
  | "CASH_TENANT_MISMATCH"
  | "CASH_STOCK_INSUFFICIENT"
  | "CASH_STOCK_REVISION_CONFLICT"
  | "CASH_IDEMPOTENCY_PAYLOAD_MISMATCH"
  | "CASH_SYNC_RESPONSE_INVALID"
  | "CASH_DISCARD_NOT_FAILED"
  | "CASH_DISCARD_NOT_FOUND"
  | "CASH_DISCARD_UNCONFIRMED"
  | "CASH_VAULT_REQUIRED"
  | "CASH_AUDIT_INVALID"
  | "CASH_AUDIT_TAMPERED";

export const CASH_ERROR_MESSAGE_KEY: Readonly<Record<CashErrorCode, OfflineMessageKey>> = Object.freeze({
  CASH_AMOUNT_INVALID: "offline.cash.tender_mismatch",
  CASH_AMOUNT_MISMATCH: "offline.cash.tender_mismatch",
  CASH_CURRENCY_INVALID: "offline.cash.tender_mismatch",
  CASH_MOVEMENT_NOT_RECEIPT: "offline.cash.tender_online_only",
  CASH_ELECTRONIC_TENDER_REFUSED: "offline.cash.tender_online_only",
  CASH_ITEM_OUTSIDE_BUNDLE: "offline.cash.item_not_offlineable",
  CASH_LINE_INVALID: "offline.cash.tender_mismatch",
  CASH_ID_INVALID: "offline.cash.tender_mismatch",
  CASH_CASHIER_UNAUTHORIZED: "offline.cash.cashier_unauthorized",
  CASH_TENANT_MISMATCH: "offline.cash.cashier_unauthorized",
  CASH_STOCK_INSUFFICIENT: "offline.conflict_parked",
  CASH_STOCK_REVISION_CONFLICT: "offline.conflict_parked",
  CASH_IDEMPOTENCY_PAYLOAD_MISMATCH: "offline.conflict_parked",
  CASH_SYNC_RESPONSE_INVALID: "offline.conflict_parked",
  CASH_DISCARD_NOT_FAILED: "offline.conflict_parked",
  CASH_DISCARD_NOT_FOUND: "offline.conflict_parked",
  CASH_DISCARD_UNCONFIRMED: "offline.store_unavailable",
  CASH_VAULT_REQUIRED: "offline.vault_unencrypted",
  CASH_AUDIT_INVALID: "offline.conflict_parked",
  CASH_AUDIT_TAMPERED: "offline.conflict_parked",
});

export class CashError extends Error {
  readonly code: CashErrorCode;
  readonly messageKey: OfflineMessageKey;
  constructor(code: CashErrorCode, messageKey?: OfflineMessageKey) {
    super(code);
    this.name = "CashError";
    this.code = code;
    this.messageKey = messageKey ?? CASH_ERROR_MESSAGE_KEY[code];
  }
}
