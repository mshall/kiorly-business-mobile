export { SMART_FORMS_FLAG_KEY, SMART_FORMS_VERSION, isSmartFormsEnabled } from "./flag";
export { SmartFormsError, isSmartFormsError } from "./errors";
export type { SmartFormsErrorCode, SmartFormsMessageKey } from "./errors";
export type {
  SmartFormsLocale, OfflineSafetyClass, OnlineOnlyCategory,
  KeyValueStorePort, DraftVaultPort, PersistedFormDraft, DraftPersistenceSaveInput, DraftPersistencePort,
  AutosaveStatus, SaveOutcome, SmartFormConfig, SmartFormSnapshot, PreparedFormSubmission, SmartFormController,
} from "./types";
export { canonicalJson, cloneJson } from "./json";
export { dirtyFieldNames } from "./dirty";
export {
  ONLINE_ONLY_CATEGORIES, isOnlineOnlyCategory, FORM_DRAFT_CLASS_RULES, assertFormDraftClassAllowed,
  retryDelayMs, MAX_DRAFT_PAYLOAD_CHARS,
} from "./policy";
export type { FormDraftClassRule, ResolvedAutosavePolicy } from "./policy";
export { toLatinDigits, formatMaskInput, MAX_MASK_LENGTH, MAX_MASK_INPUT_LENGTH } from "./masks";
export type { MaskFormatResult } from "./masks";
export { createVaultDraftPersistence, DEFAULT_SMART_FORMS_STORAGE_KEY } from "./persistence";
export type { VaultDraftPersistenceConfig } from "./persistence";
export { createSmartForm } from "./controller";
export {
  SMART_FORMS_LOCALES, SMART_FORMS_MESSAGE_KEYS, SMART_FORMS_STRING_REVIEW_STATUS, SMART_FORMS_MESSAGES,
  smartFormsMessage, smartFormsErrorMessage,
} from "./messages";
