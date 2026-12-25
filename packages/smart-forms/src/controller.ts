import { SmartFormsError, isSmartFormsError, type SmartFormsErrorCode } from "./errors";
import { canonicalJson, cloneJson } from "./json";
import { assertFormDraftClassAllowed, MAX_DRAFT_PAYLOAD_CHARS, resolveAutosavePolicy, retryDelayMs, type ResolvedAutosavePolicy } from "./policy";
import { dirtyFieldNames } from "./dirty";
import type {
  PersistedFormDraft, PreparedFormSubmission, SaveOutcome, SmartFormConfig, SmartFormController, SmartFormSnapshot,
} from "./types";

const NON_RETRYABLE_CODES = new Set<string>([
  "SMART_FORMS_VAULT_UNENCRYPTED", "SMART_FORMS_VAULT_UNREADABLE", "SMART_FORMS_INVALID_VALUE", "SMART_FORMS_DRAFT_TOO_LARGE", "SMART_FORMS_CLASS_E_REFUSED",
]);

const requireNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

export function createSmartForm<T extends Record<string, unknown>>(cfg: SmartFormConfig<T>): SmartFormController<T> {
  const opClass = cfg.opClass ?? "C";
  assertFormDraftClassAllowed(opClass, cfg.category);
  if (!requireNonEmptyString(cfg.formId) || !requireNonEmptyString(cfg.product) || !requireNonEmptyString(cfg.kind)) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
  if (!requireNonEmptyString(cfg.owner)) throw new SmartFormsError("SMART_FORMS_OWNER_REQUIRED");
  if (typeof cfg.now !== "function" || typeof cfg.newId !== "function" || !cfg.persistence) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");

  const policy: ResolvedAutosavePolicy = resolveAutosavePolicy(cfg);
  const persistence = cfg.persistence;
  let baselineValues = cloneJson(cfg.initialValues);
  let values = cloneJson(cfg.initialValues);
  assertValidValues(values);

  let baseRevision: string | null = cfg.baseRevision ?? null;
  let lastSavedRevision: number | null = null;
  let lastSavedCanonical = canonicalJson(baselineValues);
  let idempotencyKey = cfg.newId();
  if (!requireNonEmptyString(idempotencyKey)) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");

  let conflictParked = false;
  let dueAtMs: number | null = null;
  let firstPendingAtMs: number | null = null;
  let saveAttempts = 0;
  let lastSaveStatus: SmartFormSnapshot<T>["lastSaveStatus"] = "idle";
  let lastErrorCode: string = "SMART_FORMS_STORE_FAILED";
  let editsVersion = 0;

  let queueTail: Promise<void> = Promise.resolve();
  const enqueue = <R>(job: () => Promise<R>): Promise<R> => {
    const p = queueTail.then(job, job);
    queueTail = p.then(() => undefined, () => undefined);
    return p;
  };

  function assertValidValues(v: Record<string, unknown>): void {
    const c = canonicalJson(v);
    if (c.length > MAX_DRAFT_PAYLOAD_CHARS) throw new SmartFormsError("SMART_FORMS_DRAFT_TOO_LARGE");
  }

  function nowMs(): number {
    const t = cfg.now();
    if (typeof t !== "number" || !Number.isFinite(t)) throw new SmartFormsError("SMART_FORMS_INVALID_VALUE");
    return t;
  }

  const enabledNow = (): boolean => (cfg.isEnabled ? cfg.isEnabled() !== false : true);
  const currentCanonical = (): string => canonicalJson(values);
  const asT = (v: Record<string, unknown>): T => cloneJson(v) as unknown as T;

  function clearPending(): void {
    dueAtMs = null;
    firstPendingAtMs = null;
    saveAttempts = 0;
  }

  function scheduleFromEdit(): void {
    const now = nowMs();
    if (conflictParked) { dueAtMs = null; firstPendingAtMs = null; lastSaveStatus = "conflict"; return; }
    if (dueAtMs === null || firstPendingAtMs === null) firstPendingAtMs = now;
    dueAtMs = Math.min(now + policy.debounceMs, firstPendingAtMs + policy.maxWaitMs);
    saveAttempts = 0;
    lastSaveStatus = "scheduled";
  }

  function fieldErrorsNow(): Record<string, string> {
    if (!cfg.validate) return {};
    const out = cfg.validate(cloneJson(values));
    return out && typeof out === "object" ? { ...out } : {};
  }

  function snapshot(): SmartFormSnapshot<T> {
    const curC = currentCanonical();
    const dirtyFields = dirtyFieldNames(baselineValues, values);
    return {
      owner: cfg.owner,
      formId: cfg.formId,
      product: cfg.product,
      kind: cfg.kind,
      opClass: "C",
      values: asT(values),
      baseRevision,
      isDirty: dirtyFields.length > 0,
      dirtyFields,
      hasUnsavedLocalChanges: curC !== lastSavedCanonical,
      lastSavedRevision,
      conflictParked,
      pendingAutosave: !conflictParked && dueAtMs !== null,
      dueAtMs: conflictParked ? null : dueAtMs,
      saveAttempts,
      lastSaveStatus,
      fieldErrors: fieldErrorsNow(),
    };
  }

  async function performSave(explicit: boolean): Promise<SaveOutcome> {
    if (!enabledNow()) {
      lastSaveStatus = "disabled";
      return { status: "disabled" };
    }
    if (conflictParked) {
      lastSaveStatus = "conflict";
      return { status: "conflict", expectedRevision: lastSavedRevision };
    }
    if (explicit && lastSaveStatus === "failed") saveAttempts = 0;

    const curC = currentCanonical();
    const needsFirstPersist = explicit && lastSavedRevision === null;
    if (curC === lastSavedCanonical && !needsFirstPersist) {
      clearPending();
      lastSaveStatus = "unchanged";
      return { status: "unchanged", revision: lastSavedRevision };
    }

    lastSaveStatus = "saving";
    const beforeDue = dueAtMs;
    dueAtMs = null;
    const inputValues = asT(values);
    assertValidValues(inputValues);
    saveAttempts += 1;

    try {
      const stored: PersistedFormDraft = await persistence.save({
        owner: cfg.owner,
        formId: cfg.formId,
        product: cfg.product,
        kind: cfg.kind,
        values: inputValues as Record<string, unknown>,
        baseRevision,
        expectedRevision: lastSavedRevision,
        idempotencyKey,
        nowMs: nowMs(),
      });
      lastSavedRevision = stored.revision;
      lastSavedCanonical = canonicalJson(stored.values);
      if (stored.idempotencyKey) idempotencyKey = stored.idempotencyKey;
      saveAttempts = 0;
      lastSaveStatus = "saved";
      const afterC = currentCanonical();
      if (afterC !== lastSavedCanonical) {
        const now = nowMs();
        dueAtMs = beforeDue !== null ? Math.min(beforeDue, now + policy.debounceMs) : now + policy.debounceMs;
        if (firstPendingAtMs === null) firstPendingAtMs = now;
      } else {
        firstPendingAtMs = null;
        dueAtMs = null;
      }
      return { status: "saved", revision: stored.revision, draft: stored };
    } catch (e) {
      if (isSmartFormsError(e) && e.code === "SMART_FORMS_CONFLICT") {
        conflictParked = true;
        dueAtMs = null;
        firstPendingAtMs = null;
        lastSaveStatus = "conflict";
        return { status: "conflict", expectedRevision: lastSavedRevision };
      }
      const errorCode = isSmartFormsError(e) ? e.code : "SMART_FORMS_STORE_FAILED";
      lastErrorCode = errorCode;
      if (NON_RETRYABLE_CODES.has(errorCode) || saveAttempts >= policy.maxAttempts) {
        lastSaveStatus = "failed";
        dueAtMs = null;
        firstPendingAtMs = null;
        return { status: "failed", attempts: NON_RETRYABLE_CODES.has(errorCode) ? 1 : saveAttempts, errorCode };
      }
      const delay = retryDelayMs(saveAttempts, policy.retryBaseMs, policy.retryMaxMs);
      const due = nowMs() + delay;
      dueAtMs = due;
      if (firstPendingAtMs === null) firstPendingAtMs = nowMs();
      lastSaveStatus = "retry_scheduled";
      return { status: "retry_scheduled", attempt: saveAttempts, dueAtMs: due, errorCode };
    }
  }

  async function runInit(): Promise<SmartFormSnapshot<T>> {
    const editsAtStart = editsVersion;
    const stored = await persistence.load(cfg.owner, cfg.formId);
    if (stored) {
      lastSavedRevision = stored.revision;
      lastSavedCanonical = canonicalJson(stored.values);
      if (stored.idempotencyKey) idempotencyKey = stored.idempotencyKey;
      if (editsVersion === editsAtStart) {
        values = asT(stored.values);
        clearPending();
        lastSaveStatus = "idle";
      }
    } else if (editsVersion === editsAtStart) {
      lastSavedRevision = null;
      lastSavedCanonical = canonicalJson(baselineValues);
    }
    return snapshot();
  }

  let initPromise: Promise<SmartFormSnapshot<T>> | null = null;

  const controller: SmartFormController<T> = {
    init() {
      if (!initPromise) initPromise = enqueue(runInit);
      return initPromise;
    },
    getSnapshot: snapshot,
    getIdempotencyKey: () => idempotencyKey,
    setField(key, value) {
      if (!requireNonEmptyString(key)) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
      const next = { ...values, [key]: value };
      assertValidValues(next);
      values = cloneJson(next) as unknown as T;
      editsVersion += 1;
      scheduleFromEdit();
      return snapshot();
    },
    setValues(patch) {
      const next = { ...values, ...patch };
      assertValidValues(next);
      values = cloneJson(next) as unknown as T;
      editsVersion += 1;
      scheduleFromEdit();
      return snapshot();
    },
    tick() {
      return enqueue(async () => {
        if (!enabledNow()) { lastSaveStatus = "disabled"; return { status: "disabled" }; }
        if (conflictParked) { lastSaveStatus = "conflict"; return { status: "conflict", expectedRevision: lastSavedRevision }; }
        if (dueAtMs !== null && nowMs() < dueAtMs) { lastSaveStatus = "scheduled"; return { status: "scheduled", dueAtMs }; }
        if (dueAtMs === null && currentCanonical() !== lastSavedCanonical && lastSaveStatus === "failed") {
          return { status: "failed", attempts: saveAttempts, errorCode: lastErrorCode };
        }
        if (dueAtMs === null && currentCanonical() === lastSavedCanonical) { lastSaveStatus = "unchanged"; return { status: "unchanged", revision: lastSavedRevision }; }
        return performSave(false);
      });
    },
    saveNow() {
      return enqueue(() => performSave(true));
    },
    resolveConflict(input) {
      if (input.humanConfirmed !== true) return Promise.reject(new SmartFormsError("SMART_FORMS_REVIEW_REQUIRED"));
      return enqueue(async () => {
        if (input.action === "reload_stored") {
          const stored = await persistence.load(cfg.owner, cfg.formId);
          if (stored) {
            values = asT(stored.values);
            lastSavedRevision = stored.revision;
            lastSavedCanonical = canonicalJson(stored.values);
            if (stored.idempotencyKey) idempotencyKey = stored.idempotencyKey;
          } else {
            values = cloneJson(baselineValues);
            lastSavedRevision = null;
            lastSavedCanonical = canonicalJson(baselineValues);
          }
          conflictParked = false;
          clearPending();
          lastSaveStatus = "idle";
          return snapshot();
        }
        if (input.action === "keep_local_explicit") {
          const stored = await persistence.load(cfg.owner, cfg.formId);
          lastSavedRevision = stored ? stored.revision : null;
          conflictParked = false;
          lastSaveStatus = "idle";
          clearPending();
          await performSave(true);
          return snapshot();
        }
        throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
      });
    },
    discardLocalDraft(input) {
      if (input.humanConfirmed !== true) return Promise.reject(new SmartFormsError("SMART_FORMS_REVIEW_REQUIRED"));
      return enqueue(async () => {
        await persistence.remove(cfg.owner, cfg.formId);
        values = cloneJson(baselineValues);
        lastSavedRevision = null;
        lastSavedCanonical = canonicalJson(baselineValues);
        conflictParked = false;
        clearPending();
        lastSaveStatus = "idle";
        return snapshot();
      });
    },
    purgeAtSignOut() {
      return enqueue(async () => {
        await persistence.remove(cfg.owner, cfg.formId);
        values = cloneJson(baselineValues);
        lastSavedRevision = null;
        lastSavedCanonical = canonicalJson(baselineValues);
        conflictParked = false;
        clearPending();
        lastSaveStatus = "idle";
      });
    },
    completeAfterServerAccept(input) {
      return enqueue(async () => {
        assertValidValues(input.values);
        await persistence.remove(cfg.owner, cfg.formId);
        baselineValues = cloneJson(input.values);
        values = cloneJson(input.values);
        baseRevision = input.baseRevision;
        lastSavedRevision = null;
        lastSavedCanonical = canonicalJson(values);
        conflictParked = false;
        clearPending();
        lastSaveStatus = "idle";
        return snapshot();
      });
    },
    prepareSubmit(input) {
      if (input.humanConfirmed !== true) return Promise.reject(new SmartFormsError("SMART_FORMS_REVIEW_REQUIRED"));
      return enqueue(async () => {
        if (!requireNonEmptyString(input.path)) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
        if (!enabledNow()) throw new SmartFormsError("SMART_FORMS_DISABLED");
        if (conflictParked) throw new SmartFormsError("SMART_FORMS_CONFLICT_PARKED");
        if (Object.keys(fieldErrorsNow()).length > 0) throw new SmartFormsError("SMART_FORMS_VALIDATION_FAILED");
        if (lastSavedRevision === null || currentCanonical() !== lastSavedCanonical) {
          const out = await performSave(true);
          if (out.status === "conflict") throw new SmartFormsError("SMART_FORMS_CONFLICT_PARKED");
          if (out.status === "disabled") throw new SmartFormsError("SMART_FORMS_DISABLED");
          if (out.status !== "saved" && out.status !== "unchanged") throw new SmartFormsError("SMART_FORMS_STORE_FAILED");
        }
        return {
          owner: cfg.owner,
          formId: cfg.formId,
          product: cfg.product,
          kind: cfg.kind,
          values: asT(values),
          baseRevision,
          draftRevision: lastSavedRevision!,
          idempotencyKey,
          opClass: "C" as const,
          humanConfirmed: true as const,
          method: input.method,
          path: input.path,
        };
      });
    },
  };

  return controller;
}
