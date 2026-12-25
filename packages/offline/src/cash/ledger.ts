import { CashError } from "./errors";
import { assertMinorInt, sumMinor } from "./money";
import { STATUTORY_WORDING_STATUS } from "./types";

export type CashRecognitionStatus = "RECOGNIZED" | "CONFLICT_PARKED" | "FINAL_DISCARD" | "REFUSED_FINAL";
export type CashRecognitionOutcome = "APPLIED" | "DUPLICATE" | "CONFLICT" | "FAILED";

export interface CashRecognitionRecord {
  readonly tenantId: string;
  readonly idempotencyKey: string;
  readonly status: CashRecognitionStatus;
  readonly currency: string;
  readonly recognizedCashMinor: number;
  readonly serverSaleId?: string;
  readonly conflictId?: string;
  readonly firstRecognizedAtIso?: string;
  readonly updatedAtIso: string;
}

export interface CashRecognitionState {
  readonly records: Readonly<Record<string, CashRecognitionRecord>>;
}

export type CashRecognitionTransition =
  | "FIRST_RECOGNITION"
  | "RECOGNIZED_AFTER_PARKED"
  | "DUPLICATE_IGNORED"
  | "CONFLICT_AFTER_RECOGNIZED_IGNORED"
  | "DUPLICATE_AFTER_DISCARD_BLOCKED"
  | "CONFLICT_PARKED_RECORDED"
  | "CONFLICT_STILL_PARKED"
  | "PARKED_TO_FINAL_DISCARD"
  | "FINAL_DISCARD_RECORDED"
  | "FAILED_REFUSED_RECORDED"
  | "UNCHANGED";

export interface CashRecognitionResult {
  readonly state: CashRecognitionState;
  readonly transition: CashRecognitionTransition;
  readonly recognitionAddedMinor: number;
  readonly record: CashRecognitionRecord;
  readonly requiresInvestigation: boolean;
}

export interface CashRecognitionEvent {
  readonly tenantId: string;
  readonly idempotencyKey: string;
  readonly outcome: CashRecognitionOutcome;
  readonly currency: string;
  readonly cashRetainedMinor: number;
  readonly occurredAtIso: string;
  readonly serverSaleId?: string;
  readonly conflictId?: string;
  readonly resolved?: boolean;
}

export function createCashRecognitionState(): CashRecognitionState {
  return Object.freeze({ records: Object.freeze({}) });
}

const recordKey = (tenantId: string, idempotencyKey: string): string => `${encodeURIComponent(tenantId)}|${encodeURIComponent(idempotencyKey)}`;

export function getTenantRecognition(state: CashRecognitionState, tenantId: string, idempotencyKey: string): CashRecognitionRecord | undefined {
  return state.records[recordKey(tenantId, idempotencyKey)];
}

export function applyCashSyncToRecognition(state: CashRecognitionState, ev: CashRecognitionEvent): CashRecognitionResult {
  if (!ev.tenantId || !ev.idempotencyKey || !ev.occurredAtIso || Number.isNaN(Date.parse(ev.occurredAtIso))) throw new CashError("CASH_ID_INVALID");
  if (!/^[A-Z]{3}$/.test(ev.currency)) throw new CashError("CASH_CURRENCY_INVALID");
  assertMinorInt(ev.cashRetainedMinor);
  const key = recordKey(ev.tenantId, ev.idempotencyKey);
  const prev = state.records[key];
  if (prev && prev.currency !== ev.currency) throw new CashError("CASH_CURRENCY_INVALID");

  const make = (base: Partial<Pick<CashRecognitionRecord, "serverSaleId" | "conflictId" | "firstRecognizedAtIso">>, status: CashRecognitionStatus, recognizedCashMinor: number, transition: CashRecognitionTransition, requiresInvestigation = false, unchanged = false): CashRecognitionResult => {
    if (unchanged) return Object.freeze({ state, transition, recognitionAddedMinor: 0, record: prev!, requiresInvestigation });
    const added = status === "RECOGNIZED" ? recognizedCashMinor : 0;
    const rec: CashRecognitionRecord = Object.freeze({
      tenantId: ev.tenantId,
      idempotencyKey: ev.idempotencyKey,
      currency: ev.currency,
      updatedAtIso: ev.occurredAtIso,
      ...base,
      status,
      recognizedCashMinor,
    });
    const nextState: CashRecognitionState = Object.freeze({ records: Object.freeze({ ...state.records, [key]: rec }) });
    return Object.freeze({ state: nextState, transition, recognitionAddedMinor: added, record: rec, requiresInvestigation });
  };

  if (prev?.status === "RECOGNIZED") {
    if (ev.outcome === "APPLIED" || ev.outcome === "DUPLICATE") {
      return make(prev, "RECOGNIZED", prev.recognizedCashMinor, "DUPLICATE_IGNORED", false, true);
    }
    return make(prev, "RECOGNIZED", prev.recognizedCashMinor, "CONFLICT_AFTER_RECOGNIZED_IGNORED", true, true);
  }
  if (prev?.status === "FINAL_DISCARD") {
    if (ev.outcome === "APPLIED" || ev.outcome === "DUPLICATE") {
      return make(prev, "FINAL_DISCARD", 0, "DUPLICATE_AFTER_DISCARD_BLOCKED", true, true);
    }
    return make(prev, "FINAL_DISCARD", 0, "UNCHANGED", false, true);
  }
  if (ev.outcome === "APPLIED" || ev.outcome === "DUPLICATE") {
    return make({
      ...(ev.serverSaleId ? { serverSaleId: ev.serverSaleId } : prev?.serverSaleId ? { serverSaleId: prev.serverSaleId } : {}),
      firstRecognizedAtIso: prev?.firstRecognizedAtIso ?? ev.occurredAtIso,
    }, "RECOGNIZED", ev.cashRetainedMinor, prev ? "RECOGNIZED_AFTER_PARKED" : "FIRST_RECOGNITION");
  }
  if (ev.outcome === "CONFLICT") {
    if (ev.resolved === true) {
      return make({ ...(ev.conflictId ? { conflictId: ev.conflictId } : prev?.conflictId ? { conflictId: prev.conflictId } : {}) }, "FINAL_DISCARD", 0, prev ? "PARKED_TO_FINAL_DISCARD" : "FINAL_DISCARD_RECORDED");
    }
    return make({ ...(ev.conflictId ? { conflictId: ev.conflictId } : prev?.conflictId ? { conflictId: prev.conflictId } : {}) }, "CONFLICT_PARKED", 0, prev?.status === "CONFLICT_PARKED" ? "CONFLICT_STILL_PARKED" : "CONFLICT_PARKED_RECORDED");
  }
  return make({}, "REFUSED_FINAL", 0, "FAILED_REFUSED_RECORDED");
}

export function summarizeTenantCash(state: CashRecognitionState, scope: { readonly tenantId: string; readonly currency: string }): {
  readonly recognizedCashMinor: number;
  readonly recognizedCount: number;
  readonly parkedConflictCount: number;
  readonly finalDiscardCount: number;
} {
  let recognizedCashMinor = 0, recognizedCount = 0, parkedConflictCount = 0, finalDiscardCount = 0;
  for (const r of Object.values(state.records)) {
    if (r.tenantId !== scope.tenantId || r.currency !== scope.currency) continue;
    if (r.status === "RECOGNIZED") { recognizedCashMinor = sumMinor([recognizedCashMinor, r.recognizedCashMinor]); recognizedCount++; }
    else if (r.status === "CONFLICT_PARKED") parkedConflictCount++;
    else if (r.status === "FINAL_DISCARD") finalDiscardCount++;
  }
  return Object.freeze({ recognizedCashMinor, recognizedCount, parkedConflictCount, finalDiscardCount });
}

export function reconcileOfflineCashDrawer(input: {
  readonly tenantId: string;
  readonly currency: string;
  readonly openingFloatMinor: number;
  readonly localPendingCashRetainedMinor: number;
  readonly countedPhysicalCashMinor: number;
  readonly state: CashRecognitionState;
}): {
  readonly kind: "DRAWER_RECONCILIATION";
  readonly tenantId: string;
  readonly currency: string;
  readonly openingFloatMinor: number;
  readonly recognizedServerCashMinor: number;
  readonly localPendingUnconfirmedCashMinor: number;
  readonly expectedPhysicalCashMinor: number;
  readonly countedPhysicalCashMinor: number;
  readonly varianceMinor: number;
  readonly status: "BALANCED" | "OVER" | "SHORT";
  readonly recognizedCount: number;
  readonly parkedConflictCount: number;
  readonly finalDiscardCount: number;
  readonly statutoryWordingStatus: typeof STATUTORY_WORDING_STATUS;
} {
  assertMinorInt(input.openingFloatMinor);
  assertMinorInt(input.localPendingCashRetainedMinor);
  assertMinorInt(input.countedPhysicalCashMinor);
  if (!/^[A-Z]{3}$/.test(input.currency) || !input.tenantId) throw new CashError("CASH_CURRENCY_INVALID");
  const s = summarizeTenantCash(input.state, input);
  const expectedPhysicalCashMinor = sumMinor([input.openingFloatMinor, s.recognizedCashMinor, input.localPendingCashRetainedMinor]);
  const varianceMinor = input.countedPhysicalCashMinor - expectedPhysicalCashMinor;
  if (!Number.isSafeInteger(varianceMinor)) throw new CashError("CASH_AMOUNT_INVALID");
  return Object.freeze({
    kind: "DRAWER_RECONCILIATION",
    tenantId: input.tenantId,
    currency: input.currency,
    openingFloatMinor: input.openingFloatMinor,
    recognizedServerCashMinor: s.recognizedCashMinor,
    localPendingUnconfirmedCashMinor: input.localPendingCashRetainedMinor,
    expectedPhysicalCashMinor,
    countedPhysicalCashMinor: input.countedPhysicalCashMinor,
    varianceMinor,
    status: varianceMinor === 0 ? "BALANCED" : varianceMinor > 0 ? "OVER" : "SHORT",
    recognizedCount: s.recognizedCount,
    parkedConflictCount: s.parkedConflictCount,
    finalDiscardCount: s.finalDiscardCount,
    statutoryWordingStatus: STATUTORY_WORDING_STATUS,
  });
}
