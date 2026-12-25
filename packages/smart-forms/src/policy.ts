import { SmartFormsError } from "./errors";
import type { OfflineSafetyClass, OnlineOnlyCategory } from "./types";

export const MAX_DRAFT_PAYLOAD_CHARS = 65_536;

export const ONLINE_ONLY_CATEGORIES: readonly OnlineOnlyCategory[] = Object.freeze([
  "payment", "dispensing", "prescription_sign", "prescription_send", "clinical_order", "identity_change", "result_approval", "result_release",
]);

export const isOnlineOnlyCategory = (c: unknown): c is OnlineOnlyCategory =>
  typeof c === "string" && (ONLINE_ONLY_CATEGORIES as readonly string[]).includes(c);

export interface FormDraftClassRule {
  readonly class: OfflineSafetyClass;
  readonly allowedForDraftAutosave: boolean;
  readonly reason: string;
}

export const FORM_DRAFT_CLASS_RULES: Readonly<Record<OfflineSafetyClass, FormDraftClassRule>> = Object.freeze({
  A: Object.freeze({ class: "A", allowedForDraftAutosave: false, reason: "read cache belongs to offline read-cache, not form draft autosave" }),
  B: Object.freeze({ class: "B", allowedForDraftAutosave: false, reason: "idempotent acknowledgement belongs to offline write queue" }),
  C: Object.freeze({ class: "C", allowedForDraftAutosave: true, reason: "local draft only; human submit and server validation required" }),
  D: Object.freeze({ class: "D", allowedForDraftAutosave: false, reason: "queued write belongs to offline write queue, not repeated draft autosave" }),
  E: Object.freeze({ class: "E", allowedForDraftAutosave: false, reason: "online-only operation; never saved offline" }),
});

export function assertFormDraftClassAllowed(opClass: OfflineSafetyClass | string, category?: string): asserts opClass is "C" {
  if (category !== undefined && isOnlineOnlyCategory(category)) throw new SmartFormsError("SMART_FORMS_CLASS_E_REFUSED", category);
  if (opClass === "E") throw new SmartFormsError("SMART_FORMS_CLASS_E_REFUSED", category);
  if (opClass === "C") return;
  if (opClass === "A" || opClass === "B" || opClass === "D") throw new SmartFormsError("SMART_FORMS_CLASS_NOT_DRAFT");
  throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
}

export function retryDelayMs(attempt: number, baseMs: number, maxMs: number): number {
  if (!Number.isInteger(attempt) || attempt < 1 || !Number.isFinite(baseMs) || baseMs <= 0 || !Number.isFinite(maxMs) || maxMs < baseMs) {
    throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
  }
  const scaled = baseMs * Math.pow(2, Math.min(attempt - 1, 20));
  return Math.min(maxMs, scaled);
}

export interface ResolvedAutosavePolicy {
  debounceMs: number;
  maxWaitMs: number;
  maxAttempts: number;
  retryBaseMs: number;
  retryMaxMs: number;
}

export function resolveAutosavePolicy(cfg: { debounceMs?: number; maxWaitMs?: number; maxAttempts?: number; retryBaseMs?: number; retryMaxMs?: number }): ResolvedAutosavePolicy {
  const p: ResolvedAutosavePolicy = {
    debounceMs: cfg.debounceMs ?? 800,
    maxWaitMs: cfg.maxWaitMs ?? 4000,
    maxAttempts: cfg.maxAttempts ?? 3,
    retryBaseMs: cfg.retryBaseMs ?? 1000,
    retryMaxMs: cfg.retryMaxMs ?? 8000,
  };
  const okNonNeg = (n: number) => Number.isFinite(n) && n >= 0;
  if (!okNonNeg(p.debounceMs) || !okNonNeg(p.maxWaitMs) || p.maxWaitMs < p.debounceMs) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
  if (!Number.isInteger(p.maxAttempts) || p.maxAttempts < 1 || p.maxAttempts > 20) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
  if (!Number.isFinite(p.retryBaseMs) || p.retryBaseMs <= 0 || !Number.isFinite(p.retryMaxMs) || p.retryMaxMs < p.retryBaseMs) throw new SmartFormsError("SMART_FORMS_CONFIG_INVALID");
  return p;
}
