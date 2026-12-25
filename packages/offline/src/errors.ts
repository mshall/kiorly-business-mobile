import type { OnlineOnlyCategory } from "./types";

export type OfflineErrorCode =
  | "OFFLINE_CLASS_E_REFUSED"
  | "OFFLINE_CLASS_REQUIRED"
  | "OFFLINE_CLASS_UNKNOWN"
  | "OFFLINE_CLASS_MISMATCH"
  | "OFFLINE_CLASS_NOT_QUEUEABLE"
  | "OFFLINE_PRECONDITION_REQUIRED"
  | "OFFLINE_REVIEW_REQUIRED"
  | "OFFLINE_NOT_A_WRITE"
  | "OFFLINE_OWNER_REQUIRED"
  | "OFFLINE_VAULT_UNENCRYPTED"
  | "OFFLINE_STORE_UNAVAILABLE"
  | "OFFLINE_DISABLED"
  | "OFFLINE_DRAFT_NOT_FOUND"
  | "OFFLINE_DRAFT_LOCKED";

/** Message keys a UI maps to text (see `offlineMessage`). Keys, never sentences, cross the package boundary. */
export type OfflineMessageKey =
  | "offline.refused.online_only"
  | "offline.refused.class_unknown"
  | "offline.refused.not_queueable"
  | "offline.refused.precondition_required"
  | "offline.refused.review_required"
  | "offline.store_unavailable"
  | "offline.vault_unencrypted"
  | "offline.disabled"
  | "offline.draft_not_found"
  | "offline.draft_locked"
  | "offline.queued"
  | "offline.conflict_parked"
  | "offline.cash.tender_online_only"
  | "offline.cash.cashier_unauthorized"
  | "offline.cash.item_not_offlineable"
  | "offline.cash.tender_mismatch";

const KEYS: Record<OfflineErrorCode, OfflineMessageKey> = {
  OFFLINE_CLASS_E_REFUSED: "offline.refused.online_only",
  OFFLINE_CLASS_REQUIRED: "offline.refused.class_unknown",
  OFFLINE_CLASS_UNKNOWN: "offline.refused.class_unknown",
  OFFLINE_CLASS_MISMATCH: "offline.refused.class_unknown",
  OFFLINE_CLASS_NOT_QUEUEABLE: "offline.refused.not_queueable",
  OFFLINE_PRECONDITION_REQUIRED: "offline.refused.precondition_required",
  OFFLINE_REVIEW_REQUIRED: "offline.refused.review_required",
  OFFLINE_NOT_A_WRITE: "offline.refused.not_queueable",
  OFFLINE_OWNER_REQUIRED: "offline.refused.not_queueable",
  OFFLINE_VAULT_UNENCRYPTED: "offline.vault_unencrypted",
  OFFLINE_STORE_UNAVAILABLE: "offline.store_unavailable",
  OFFLINE_DISABLED: "offline.disabled",
  OFFLINE_DRAFT_NOT_FOUND: "offline.draft_not_found",
  OFFLINE_DRAFT_LOCKED: "offline.draft_locked",
};

/**
 * Typed refusal. `message` is the code (stable, safe to log) and carries no record content;
 * `messageKey` is what a screen shows after mapping it through `offlineMessage`.
 */
export class OfflineError extends Error {
  readonly code: OfflineErrorCode;
  readonly messageKey: OfflineMessageKey;
  /** Set for class E refusals: which online-only category was hit. */
  readonly category?: OnlineOnlyCategory | string;
  constructor(code: OfflineErrorCode, category?: string) {
    super(code);
    this.name = "OfflineError";
    this.code = code;
    this.messageKey = KEYS[code];
    this.category = category;
  }
}

export const isOfflineError = (e: unknown): e is OfflineError => e instanceof OfflineError || (!!e && typeof e === "object" && (e as { name?: string }).name === "OfflineError" && typeof (e as { code?: unknown }).code === "string");
