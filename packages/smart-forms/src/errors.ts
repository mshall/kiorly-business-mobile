export type SmartFormsErrorCode =
  | "SMART_FORMS_CLASS_E_REFUSED"
  | "SMART_FORMS_CLASS_NOT_DRAFT"
  | "SMART_FORMS_VAULT_UNENCRYPTED"
  | "SMART_FORMS_VAULT_UNREADABLE"
  | "SMART_FORMS_CONFLICT"
  | "SMART_FORMS_CONFLICT_PARKED"
  | "SMART_FORMS_OWNER_REQUIRED"
  | "SMART_FORMS_CONFIG_INVALID"
  | "SMART_FORMS_INVALID_VALUE"
  | "SMART_FORMS_DRAFT_TOO_LARGE"
  | "SMART_FORMS_INVALID_MASK"
  | "SMART_FORMS_REVIEW_REQUIRED"
  | "SMART_FORMS_VALIDATION_FAILED"
  | "SMART_FORMS_DISABLED"
  | "SMART_FORMS_STORE_FAILED";

export type SmartFormsMessageKey =
  | "smartforms.saved"
  | "smartforms.unchanged"
  | "smartforms.scheduled"
  | "smartforms.disabled"
  | "smartforms.refused.online_only"
  | "smartforms.refused.class_not_draft"
  | "smartforms.vault_unencrypted"
  | "smartforms.vault_unreadable"
  | "smartforms.store_failed"
  | "smartforms.conflict_parked"
  | "smartforms.review_required"
  | "smartforms.validation_failed"
  | "smartforms.invalid_value"
  | "smartforms.draft_too_large"
  | "smartforms.invalid_mask"
  | "smartforms.config_invalid"
  | "smartforms.owner_required";

const KEYS: Record<SmartFormsErrorCode, SmartFormsMessageKey> = {
  SMART_FORMS_CLASS_E_REFUSED: "smartforms.refused.online_only",
  SMART_FORMS_CLASS_NOT_DRAFT: "smartforms.refused.class_not_draft",
  SMART_FORMS_VAULT_UNENCRYPTED: "smartforms.vault_unencrypted",
  SMART_FORMS_VAULT_UNREADABLE: "smartforms.vault_unreadable",
  SMART_FORMS_CONFLICT: "smartforms.conflict_parked",
  SMART_FORMS_CONFLICT_PARKED: "smartforms.conflict_parked",
  SMART_FORMS_OWNER_REQUIRED: "smartforms.owner_required",
  SMART_FORMS_CONFIG_INVALID: "smartforms.config_invalid",
  SMART_FORMS_INVALID_VALUE: "smartforms.invalid_value",
  SMART_FORMS_DRAFT_TOO_LARGE: "smartforms.draft_too_large",
  SMART_FORMS_INVALID_MASK: "smartforms.invalid_mask",
  SMART_FORMS_REVIEW_REQUIRED: "smartforms.review_required",
  SMART_FORMS_VALIDATION_FAILED: "smartforms.validation_failed",
  SMART_FORMS_DISABLED: "smartforms.disabled",
  SMART_FORMS_STORE_FAILED: "smartforms.store_failed",
};

export class SmartFormsError extends Error {
  readonly code: SmartFormsErrorCode;
  readonly messageKey: SmartFormsMessageKey;
  readonly category?: string;
  constructor(code: SmartFormsErrorCode, category?: string) {
    super(code);
    this.name = "SmartFormsError";
    this.code = code;
    this.messageKey = KEYS[code];
    if (category !== undefined) this.category = category;
  }
}

export const isSmartFormsError = (e: unknown): e is SmartFormsError =>
  e instanceof SmartFormsError ||
  (!!e && typeof e === "object" && (e as { name?: unknown }).name === "SmartFormsError" && typeof (e as { code?: unknown }).code === "string");
