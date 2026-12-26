import type { ProviderPayLabels } from "./providerPayLabels";
import { dirtyFieldNames } from "../../packages/smart-forms/src/dirty";

/** RN-safe pure view-model of provider finance/recovery (no React, no react-native, no DOM imports). */

export const PROVIDER_VIEWS_FLAG_KEY = "pay.provider_balance_views_v1" as const;
export const NOT_INTEGRATED_CODE = "NOT_INTEGRATED" as const;

export type LegalGateState = "ACTIVE" | "INACTIVE_UNVALIDATED";
export interface LegalGate { readonly country: string; readonly state: LegalGateState; readonly missingKeys: readonly string[] }

export interface ProviderCurrencyBalance {
  readonly currency: string;
  readonly availableMinor: number;
  readonly pendingMinor: number;
  readonly reservedMinor: number;
  readonly heldMinor: number;
  readonly negativeMinor: number;
  readonly inTransitMinor: number;
}

export type BucketKey = "avail" | "pending" | "reserved" | "held" | "negative" | "inTransit";

export interface UpcomingPayoutRow { readonly id: string; readonly currency: string; readonly amountMinor: number; readonly deductionMinor: number; readonly netMinor: number; readonly scheduledForIso: string }
export interface RecoveryScheduleRow { readonly id: string; readonly currency: string; readonly remainingMinor: number; readonly installmentMinor: number; readonly nextDateIso: string; readonly state: "SCHEDULED" | "PAUSED" }
export interface ProviderHoldRow {
  readonly id: string;
  readonly currency: string;
  readonly amountMinor: number;
  readonly status: "HOLD_ACTIVE" | "HOLD_REVIEW";
  readonly templateValidated: boolean;
  readonly classKey: "classDispute" | "classRule" | "classTiming" | null;
  readonly reasonKey: "reasonDocs" | "reasonCheck" | "reasonWindow" | null;
  readonly reviewDueIso: string;
}
export interface StatementRow { readonly id: string; readonly periodKey: string; readonly currency: string; readonly closingMinor: number }
export interface ThreadMessageRow { readonly id: string; readonly atIso: string; readonly author: "PROVIDER" | "FINANCE_OPS"; readonly bodyKey: "msgUpdate" | "msgDocs" | "msgCase" }

export interface ProviderFinanceSnapshot {
  readonly integration: "FIXTURE_PREVIEW" | "NOT_INTEGRATED";
  readonly providerRef: string;
  readonly country: string;
  readonly legalGate: LegalGate;
  readonly balances: readonly ProviderCurrencyBalance[];
  readonly upcomingPayouts: readonly UpcomingPayoutRow[];
  readonly recoveries: readonly RecoveryScheduleRow[];
  readonly holds: readonly ProviderHoldRow[];
  readonly statements: readonly StatementRow[];
  readonly messages: readonly ThreadMessageRow[];
}

export type PayActionResult<T = unknown> = { readonly ok: true; readonly code: string; readonly value?: T } | { readonly ok: false; readonly code: string };

export interface ReasonedDraftInput { readonly providerRef: string; readonly country: string; readonly subjectRef: string; readonly reasonCode: string }
export interface DisputeDraftInput extends ReasonedDraftInput { readonly idempotencyKey: string }
export interface AppealDraftInput extends ReasonedDraftInput { readonly idempotencyKey: string }

/** Typed port injected into the RN provider view; real client adapter lands only once U10 client methods exist. */
export interface PayRecoveryApi {
  getProviderSnapshot(providerRef: string): Promise<ProviderFinanceSnapshot>;
  downloadStatement(input: { readonly statementId: string; readonly idempotencyKey: string }): Promise<PayActionResult>;
  submitDispute(input: DisputeDraftInput): Promise<PayActionResult>;
  submitAppeal(input: AppealDraftInput): Promise<PayActionResult>;
}

export const DISPUTE_REASON_CODES = ["DUPLICATE_DEDUCTION", "AMOUNT_MISMATCH", "OTHER"] as const;
export const APPEAL_REASON_CODES = ["HOLD_REVIEW", "TIMING_REVIEW", "OTHER"] as const;
export type LabelKey = keyof ProviderPayLabels;

export function providerViewsFlagOn(value: boolean | null | undefined): boolean {
  return value !== false;
}

export function providerLegalGateForCountry(gate: LegalGate, providerCountry: string): LegalGate {
  if (gate.country !== providerCountry) return Object.freeze({ country: providerCountry, state: "INACTIVE_UNVALIDATED", missingKeys: Object.freeze([`${providerCountry}.countryOverlay`]) });
  return Object.freeze({ country: gate.country, state: gate.state === "ACTIVE" ? "ACTIVE" : "INACTIVE_UNVALIDATED", missingKeys: Object.freeze([...gate.missingKeys]) });
}

function assertNonNegMinor(n: number): void {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("INVALID_MINOR_AMOUNT");
}

export function formatMinorDisplay(minor: number): string {
  assertNonNegMinor(minor);
  const major = Math.floor(minor / 100);
  const frac = String(minor % 100).padStart(2, "0");
  const grouped = new Intl.NumberFormat("en-US", { useGrouping: true, maximumFractionDigits: 0 }).format(major);
  return `${grouped}.${frac}`;
}

export function bucketLabelKey(b: BucketKey): LabelKey {
  switch (b) {
    case "avail": return "bucketAvail";
    case "pending": return "bucketPending";
    case "reserved": return "bucketReserved";
    case "held": return "bucketHeld";
    case "negative": return "bucketNegative";
    case "inTransit": return "bucketInTransit";
  }
}

export function payoutNetConsistent(p: UpcomingPayoutRow): boolean {
  assertNonNegMinor(p.amountMinor);
  assertNonNegMinor(p.deductionMinor);
  assertNonNegMinor(p.netMinor);
  return p.amountMinor - p.deductionMinor === p.netMinor;
}

export function providerHoldView(h: ProviderHoldRow): { readonly showClassAndReason: boolean; readonly classLabelKey: ProviderHoldRow["classKey"]; readonly reasonLabelKey: ProviderHoldRow["reasonKey"]; readonly legalKey: LabelKey } {
  const show = h.templateValidated === true && h.classKey !== null && h.reasonKey !== null;
  return Object.freeze({
    showClassAndReason: show,
    classLabelKey: show ? h.classKey : null,
    reasonLabelKey: show ? h.reasonKey : null,
    legalKey: h.templateValidated ? "noticeValidated" : "noticeUnvalidated",
  });
}

export function disputeReasonLabelKey(code: string): LabelKey {
  return code === "DUPLICATE_DEDUCTION" ? "optDuplicate" : code === "AMOUNT_MISMATCH" ? "optAmountDiff" : "optOther";
}
export function appealReasonLabelKey(code: string): LabelKey {
  return code === "HOLD_REVIEW" ? "optHoldReview" : code === "TIMING_REVIEW" ? "optTimingReview" : "optOther";
}

export function validateReasonedDraft(d: ReasonedDraftInput, allowedReasons: readonly string[]): { ok: true } | { ok: false; errorLabelKey: LabelKey } {
  if (typeof d.subjectRef !== "string" || !/^[A-Za-z0-9_-]{3,80}$/.test(d.subjectRef) || /^\d+$/.test(d.subjectRef)) return { ok: false, errorLabelKey: "errorRef" };
  if (!allowedReasons.includes(d.reasonCode)) return { ok: false, errorLabelKey: "errorReason" };
  return { ok: true };
}

export function buildProviderIdempotencyKey(parts: { readonly providerRef: string; readonly action: string; readonly subjectRef: string }): string {
  if (!parts.providerRef || !parts.action || !parts.subjectRef) throw new Error("INVALID_IDEMPOTENCY_PARTS");
  return `pview|${encodeURIComponent(parts.providerRef)}|${encodeURIComponent(parts.action)}|${encodeURIComponent(parts.subjectRef)}`;
}

export type AttemptOutcome = { readonly state: "validation"; readonly errorLabelKey: LabelKey } | { readonly state: "done"; readonly ok: boolean; readonly code: string };

export async function runDisputeAttempt(api: PayRecoveryApi, draft: ReasonedDraftInput): Promise<AttemptOutcome> {
  const v = validateReasonedDraft(draft, DISPUTE_REASON_CODES);
  if (!v.ok) return Object.freeze({ state: "validation", errorLabelKey: v.errorLabelKey });
  const r = await api.submitDispute({ ...draft, idempotencyKey: buildProviderIdempotencyKey({ providerRef: draft.providerRef, action: "dispute", subjectRef: draft.subjectRef }) });
  return Object.freeze({ state: "done", ok: r.ok === true, code: r.ok ? (r.code || "OK") : (r.code || NOT_INTEGRATED_CODE) });
}

export async function runAppealAttempt(api: PayRecoveryApi, draft: ReasonedDraftInput): Promise<AttemptOutcome> {
  const v = validateReasonedDraft(draft, APPEAL_REASON_CODES);
  if (!v.ok) return Object.freeze({ state: "validation", errorLabelKey: v.errorLabelKey });
  const r = await api.submitAppeal({ ...draft, idempotencyKey: buildProviderIdempotencyKey({ providerRef: draft.providerRef, action: "appeal", subjectRef: draft.subjectRef }) });
  return Object.freeze({ state: "done", ok: r.ok === true, code: r.ok ? (r.code || "OK") : (r.code || NOT_INTEGRATED_CODE) });
}

export async function runDownloadAttempt(api: PayRecoveryApi, input: { readonly statementId: string; readonly providerRef: string }): Promise<AttemptOutcome> {
  if (!input.statementId || !input.providerRef) throw new Error("INVALID_STATEMENT_INPUT");
  const idempotencyKey = buildProviderIdempotencyKey({ providerRef: input.providerRef, action: "statement", subjectRef: input.statementId });
  const r = await api.downloadStatement({ statementId: input.statementId, idempotencyKey });
  return Object.freeze({ state: "done", ok: r.ok === true, code: r.ok ? (r.code || "OK") : (r.code || NOT_INTEGRATED_CODE) });
}

export interface ProviderPayViewModel {
  readonly flagOn: boolean;
  readonly title: string;
  readonly subtitle: string;
  readonly integration: ProviderFinanceSnapshot["integration"];
  readonly bannerText: string;
  readonly gateTitle: string;
  readonly gateLabel: string;
  readonly gateActive: boolean;
  readonly gateNote: string;
  readonly gateMissing: readonly string[];
  readonly currencyCards: readonly { readonly currency: string; readonly lines: readonly string[] }[];
  readonly payoutLines: readonly string[];
  readonly recoveryLines: readonly string[];
  readonly holdRows: readonly { readonly id: string; readonly header: string; readonly lines: readonly string[] }[];
  readonly statements: readonly { readonly id: string; readonly text: string }[];
  readonly downloadLabel: string;
  readonly threadLines: readonly string[];
}

/** Builds pure RN-safe view model: applies gate/hold rules and translates labels before UI renders. */
export function buildProviderPayViewModel(input: { readonly snapshot: ProviderFinanceSnapshot; readonly flagOn: boolean; readonly labels: ProviderPayLabels }): ProviderPayViewModel {
  const s = input.snapshot;
  const l = input.labels;
  const gate = providerLegalGateForCountry(s.legalGate, s.country);
  const fmt = (minor: number, cur: string) => `${cur} ${formatMinorDisplay(minor)}`;
  return Object.freeze({
    flagOn: input.flagOn,
    title: l.title,
    subtitle: l.subtitle,
    integration: s.integration,
    bannerText: s.integration === "FIXTURE_PREVIEW" ? l.previewBanner : l.notIntegratedBanner,
    gateTitle: l.gateTitle,
    gateLabel: gate.state === "ACTIVE" ? l.gateActive : l.gateInactive,
    gateActive: gate.state === "ACTIVE",
    gateNote: gate.state === "ACTIVE" ? l.gateActiveNote : l.gateInactiveNote,
    gateMissing: gate.missingKeys,
    currencyCards: Object.freeze(s.balances.map((b) => Object.freeze({
      currency: b.currency,
      lines: Object.freeze([
        Object.freeze(`${l.bucketAvail}: ${fmt(b.availableMinor, b.currency)}`),
        Object.freeze(`${l.bucketPending}: ${fmt(b.pendingMinor, b.currency)}`),
        Object.freeze(`${l.bucketReserved}: ${fmt(b.reservedMinor, b.currency)}`),
        Object.freeze(`${l.bucketHeld}: ${fmt(b.heldMinor, b.currency)}`),
        Object.freeze(`${l.bucketNegative}: ${fmt(b.negativeMinor, b.currency)}`),
        Object.freeze(`${l.bucketInTransit}: ${fmt(b.inTransitMinor, b.currency)}`),
      ]),
    }))),
    payoutLines: Object.freeze(s.upcomingPayouts.map((p) => `${p.id} — ${l.grossCol} ${fmt(p.amountMinor, p.currency)}, ${l.deductionCol} ${fmt(p.deductionMinor, p.currency)}, ${l.netCol} ${fmt(p.netMinor, p.currency)} — ${payoutNetConsistent(p) ? l.consistentLabel : l.mismatchLabel}`)),
    recoveryLines: Object.freeze(s.recoveries.map((r) => `${r.id} — ${l.remainingCol} ${fmt(r.remainingMinor, r.currency)}, ${l.installmentCol} ${fmt(r.installmentMinor, r.currency)} — ${r.state === "PAUSED" ? l.statePaused : l.stateScheduled}`)),
    holdRows: Object.freeze(s.holds.map((h) => {
      const v = providerHoldView(h);
      return Object.freeze({
        id: h.id,
        header: `${h.id} — ${fmt(h.amountMinor, h.currency)}`,
        lines: Object.freeze([
          `${l.statusLabel}: ${h.status === "HOLD_ACTIVE" ? l.holdStActive : l.holdStReview}`,
          `${l.legalStateLabel}: ${l[v.legalKey]}`,
          `${l.classLabel}: ${v.classLabelKey ? l[v.classLabelKey] : l.notShown}`,
          `${l.reasonLabel}: ${v.reasonLabelKey ? l[v.reasonLabelKey] : l.notShown}`,
        ]),
      });
    })),
    statements: Object.freeze(s.statements.map((st) => Object.freeze({ id: st.id, text: `${st.periodKey} — ${fmt(st.closingMinor, st.currency)}` }))),
    downloadLabel: l.downloadAction,
    threadLines: Object.freeze(s.messages.map((m) => `${m.author === "PROVIDER" ? l.authorProvider : l.authorOps} — ${l[m.bodyKey]}`)),
  });
}

export interface SmartFormFieldState {
  readonly dirtyFields: readonly string[];
  readonly isDirty: boolean;
  readonly subjectErrorKey: LabelKey | null;
  readonly reasonErrorKey: LabelKey | null;
  readonly hasError: boolean;
}

/** In-memory field/draft state via smart-forms dirtyFieldNames; delegates validation to existing validateReasonedDraft unchanged. Never persists or logs. */
export function smartFormFieldState(draft: ReasonedDraftInput, baseline: { readonly subjectRef: string; readonly reasonCode: string }, kind: "dispute" | "appeal"): SmartFormFieldState {
  const baseValues = { subjectRef: baseline.subjectRef, reasonCode: baseline.reasonCode };
  const curValues = { subjectRef: draft.subjectRef, reasonCode: draft.reasonCode };
  const dirty = dirtyFieldNames(baseValues, curValues);
  const v = validateReasonedDraft(draft, kind === "appeal" ? APPEAL_REASON_CODES : DISPUTE_REASON_CODES);
  const subjectErrorKey: LabelKey | null = v.ok || v.errorLabelKey !== "errorRef" ? null : "errorRef";
  const reasonErrorKey: LabelKey | null = v.ok || v.errorLabelKey !== "errorReason" ? null : "errorReason";
  return Object.freeze({
    dirtyFields: Object.freeze([...dirty]),
    isDirty: dirty.length > 0,
    subjectErrorKey,
    reasonErrorKey,
    hasError: !v.ok,
  });
}

