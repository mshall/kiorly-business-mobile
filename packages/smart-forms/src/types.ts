export type SmartFormsLocale = "ar" | "en" | "fr" | "es";
export type OfflineSafetyClass = "A" | "B" | "C" | "D" | "E";
export type OnlineOnlyCategory =
  | "payment"
  | "dispensing"
  | "prescription_sign"
  | "prescription_send"
  | "clinical_order"
  | "identity_change"
  | "result_approval"
  | "result_release";

/** Structurally identical to @kiorly/offline KeyValueStore. Apps pass their existing offline storage port. */
export interface KeyValueStorePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Structurally identical to @kiorly/offline VaultPort. Apps pass their existing offline vault port; no key or cipher lives here. */
export interface DraftVaultPort {
  readonly encryptsAtRest: boolean;
  seal(text: string): Promise<string>;
  open(stored: string): Promise<string | null>;
  isSealed(stored: string): boolean;
}

export interface PersistedFormDraft {
  owner: string;
  formId: string;
  product: string;
  kind: string;
  values: Record<string, unknown>;
  baseRevision: string | null;
  /** Monotonic compare-and-set revision of this persisted draft (>= 1); not the server record revision. */
  revision: number;
  /** Stable per local draft across saves and retries. */
  idempotencyKey: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DraftPersistenceSaveInput {
  owner: string;
  formId: string;
  product: string;
  kind: string;
  values: Record<string, unknown>;
  baseRevision: string | null;
  /** Expected current stored revision; `null` expects no stored draft for (owner, formId). */
  expectedRevision: number | null;
  idempotencyKey: string;
  nowMs: number;
}

export interface DraftPersistencePort {
  load(owner: string, formId: string): Promise<PersistedFormDraft | null>;
  /** Compare-and-set write: throws a SmartFormsError with code SMART_FORMS_CONFLICT on stale expectedRevision. */
  save(input: DraftPersistenceSaveInput): Promise<PersistedFormDraft>;
  remove(owner: string, formId: string): Promise<boolean>;
}

export type AutosaveStatus = "idle" | "scheduled" | "saving" | "saved" | "unchanged" | "disabled" | "retry_scheduled" | "failed" | "conflict";

export type SaveOutcome =
  | { status: "saved"; revision: number; draft: PersistedFormDraft }
  | { status: "unchanged"; revision: number | null }
  | { status: "disabled" }
  | { status: "scheduled"; dueAtMs: number }
  | { status: "retry_scheduled"; attempt: number; dueAtMs: number; errorCode: string }
  | { status: "failed"; attempts: number; errorCode: string }
  | { status: "conflict"; expectedRevision: number | null };

export interface SmartFormConfig<T extends Record<string, unknown>> {
  formId: string;
  owner: string;
  product: string;
  kind: string;
  initialValues: T;
  /** Server record revision when editing started (null for a new record). Passed to offline precondition on submit. */
  baseRevision?: string | null;
  /** Defaults to C. Any other class is refused at construction (E and online-only categories throw SMART_FORMS_CLASS_E_REFUSED). */
  opClass?: OfflineSafetyClass;
  category?: string;
  persistence: DraftPersistencePort;
  now: () => number;
  newId: () => string;
  /** Live kill switch check (`kuxf.smart_forms`); false disables autosave/saveNow and prepareSubmit, never deletes stored drafts. */
  isEnabled?: () => boolean;
  debounceMs?: number;
  maxWaitMs?: number;
  maxAttempts?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  /** Pure client-side field check -> map of field to message key. Gates prepareSubmit only, NEVER local draft autosave. */
  validate?: (values: T) => Record<string, string>;
}

export interface SmartFormSnapshot<T extends Record<string, unknown>> {
  owner: string;
  formId: string;
  product: string;
  kind: string;
  opClass: "C";
  values: T;
  baseRevision: string | null;
  /** Current values differ from the last server-validated baseline. Local draft saves never clear this. */
  isDirty: boolean;
  dirtyFields: string[];
  /** Current values differ from the last persisted local draft. */
  hasUnsavedLocalChanges: boolean;
  lastSavedRevision: number | null;
  conflictParked: boolean;
  pendingAutosave: boolean;
  dueAtMs: number | null;
  saveAttempts: number;
  lastSaveStatus: AutosaveStatus;
  fieldErrors: Record<string, string>;
}

export interface PreparedFormSubmission<T extends Record<string, unknown>> {
  owner: string;
  formId: string;
  product: string;
  kind: string;
  values: T;
  baseRevision: string | null;
  draftRevision: number;
  idempotencyKey: string;
  opClass: "C";
  humanConfirmed: true;
  method: "POST" | "PUT" | "PATCH";
  path: string;
}

export interface SmartFormController<T extends Record<string, unknown>> {
  init(): Promise<SmartFormSnapshot<T>>;
  getSnapshot(): SmartFormSnapshot<T>;
  getIdempotencyKey(): string;
  setField(key: string, value: unknown): SmartFormSnapshot<T>;
  setValues(patch: Record<string, unknown>): SmartFormSnapshot<T>;
  tick(): Promise<SaveOutcome>;
  saveNow(): Promise<SaveOutcome>;
  resolveConflict(input: { action: "reload_stored" | "keep_local_explicit"; humanConfirmed: boolean }): Promise<SmartFormSnapshot<T>>;
  discardLocalDraft(input: { humanConfirmed: boolean }): Promise<SmartFormSnapshot<T>>;
  purgeAtSignOut(): Promise<void>;
  completeAfterServerAccept(input: { values: T; baseRevision: string | null }): Promise<SmartFormSnapshot<T>>;
  prepareSubmit(input: { humanConfirmed: boolean; method: "POST" | "PUT" | "PATCH"; path: string }): Promise<PreparedFormSubmission<T>>;
}
