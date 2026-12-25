import type { KeyValueStore, VaultPort } from "../types";

export const CASH_MOVEMENT_KIND = "CASH_RECEIVED" as const;
export const CASH_OFFLINE_OPERATION_KIND = "cash.receipt.received";
export const CASH_OFFLINE_FLAG_KEY = "kuxf.offline";
export const CASH_SALE_PERMISSION = "pos.sell";
export const CASH_SYNC_PATH_DEFAULT = "/pos/sync";
export const CASH_QUEUE_STORAGE_KEY = "kiorly-offline-cash-queue-v1";
export const CASH_TOMBSTONE_STORAGE_KEY = "kiorly-offline-cash-discards-v1";
export const CASH_STRING_REVIEW = "MACHINE_DRAFT" as const;
export const STATUTORY_WORDING_STATUS = "SEPARATE_LEGAL_VALIDATION_REQUIRED" as const;

export interface CashPaymentInput {
  method: string;
  amountMinor: number;
}

export interface CashLineInput {
  itemId: string;
  quantity: number;
  unitPriceMinor: number;
  baseStockRevision?: string;
}

export interface OfflineCashSaleInput {
  tenantId: string;
  branchId: string;
  shiftId: string;
  deviceId: string;
  localSaleId: string;
  createdAtIso: string;
  currency: string;
  lines: readonly CashLineInput[];
  payments: readonly CashPaymentInput[];
  movementKind?: string;
}

export interface CashierAuthContext {
  actorId: string;
  tenantId: string;
  permissions: readonly string[];
  activeShiftId: string | null;
}

export interface ProvisionalCashReceipt {
  readonly receiptRef: string;
  readonly kind: typeof CASH_MOVEMENT_KIND;
  readonly provisional: true;
  readonly status: "PROVISIONAL_OFFLINE";
  readonly tenantId: string;
  readonly branchId: string;
  readonly shiftId: string;
  readonly localSaleId: string;
  readonly idempotencyKey: string;
  readonly currency: string;
  readonly totalMinor: number;
  readonly tenderedMinor: number;
  readonly changeDueMinor: number;
  readonly cashRetainedMinor: number;
  readonly createdAtIso: string;
  readonly statutoryWording: null;
  readonly statutoryWordingStatus: typeof STATUTORY_WORDING_STATUS;
}

export interface CashQueueBody {
  readonly kind: typeof CASH_MOVEMENT_KIND;
  readonly tenantId: string;
  readonly branchId: string;
  readonly shiftId: string;
  readonly deviceId: string;
  readonly localSaleId: string;
  readonly clientCreatedAt: string;
  readonly currency: string;
  readonly lines: readonly { readonly itemId: string; readonly quantity: number; readonly unitPriceMinor: number }[];
  readonly payments: readonly { readonly method: "CASH"; readonly amountMinor: number }[];
  readonly totalMinor: number;
  readonly cashRetainedMinor: number;
  readonly provisionalReceiptRef: string;
}

export interface OfflineCashClientConfig {
  readonly storage: KeyValueStore;
  readonly vault: VaultPort;
  readonly isEnabled?: () => boolean;
  readonly now?: () => Date;
  readonly syncPath?: string;
  readonly storageKey?: string;
  readonly tombstoneStorageKey?: string;
  readonly toSyncLine?: (line: { readonly itemId: string; readonly quantity: number; readonly unitPriceMinor: number }) => Record<string, unknown>;
  readonly toSyncSale?: (body: CashQueueBody, idempotencyKey: string) => Record<string, unknown>;
}

export interface CashSyncServerItem {
  readonly idempotencyKey: string;
  readonly status: "APPLIED" | "DUPLICATE" | "CONFLICT" | string;
  readonly saleId?: string;
  readonly reason?: string;
  readonly reasonCode?: string;
  readonly conflictId?: string;
  readonly resolved?: boolean;
  readonly tenantId?: string;
}

export interface CashSyncRequest {
  readonly tenantId: string;
  readonly branchId: string;
  readonly sales: readonly Record<string, unknown>[];
}

export type PostCashSync = (req: CashSyncRequest) => Promise<{ results: readonly CashSyncServerItem[]; tenantId?: string }>;

export interface CashSyncOutcomeEvent {
  readonly outcome: "APPLIED" | "DUPLICATE";
  readonly tenantId: string;
  readonly idempotencyKey: string;
  readonly serverSaleId?: string;
  readonly duplicate: boolean;
  readonly body: CashQueueBody;
  readonly confirmedAtIso: string;
}

export interface ParkedCashSale {
  readonly id: string;
  readonly provisionalReceiptRef: string;
  readonly totalMinor: number;
  readonly currency: string;
  readonly createdAtIso: string;
  readonly status: "conflict" | "failed";
  readonly reasonCode: string;
  readonly final: boolean;
  readonly conflictId?: string;
}

export type { KeyValueStore, VaultPort };
