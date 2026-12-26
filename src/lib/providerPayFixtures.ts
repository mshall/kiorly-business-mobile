import { NOT_INTEGRATED_CODE, type PayActionResult, type PayRecoveryApi, type ProviderFinanceSnapshot } from "./providerPayRecoveryModel";

export const UNINTEGRATED_EMPTY_SNAPSHOT: ProviderFinanceSnapshot = Object.freeze({
  integration: "NOT_INTEGRATED",
  providerRef: "",
  country: "",
  legalGate: Object.freeze({ country: "", state: "INACTIVE_UNVALIDATED" as const, missingKeys: Object.freeze([]) }),
  balances: Object.freeze([]),
  upcomingPayouts: Object.freeze([]),
  recoveries: Object.freeze([]),
  holds: Object.freeze([]),
  statements: Object.freeze([]),
  messages: Object.freeze([]),
});

export const SYNTHETIC_PROVIDER_SNAPSHOT: ProviderFinanceSnapshot = Object.freeze({
  integration: "FIXTURE_PREVIEW",
  providerRef: "prov-rn-syn-01",
  country: "EG",
  legalGate: Object.freeze({ country: "EG", state: "INACTIVE_UNVALIDATED" as const, missingKeys: Object.freeze(["EG.recoveryCapMinor", "EG.reviewWindowDays"]) }),
  balances: Object.freeze([
    Object.freeze({ currency: "EGP", availableMinor: 120000, pendingMinor: 45000, reservedMinor: 15000, heldMinor: 90000, negativeMinor: 0, inTransitMinor: 30000 }),
    Object.freeze({ currency: "SAR", availableMinor: 80000, pendingMinor: 20000, reservedMinor: 5000, heldMinor: 40000, negativeMinor: 1200, inTransitMinor: 15000 }),
  ]),
  upcomingPayouts: Object.freeze([
    Object.freeze({ id: "po-rn-01", currency: "EGP", amountMinor: 50000, deductionMinor: 12000, netMinor: 38000, scheduledForIso: "2027-01-05T00:00:00.000Z" }),
  ]),
  recoveries: Object.freeze([
    Object.freeze({ id: "rc-rn-01", currency: "EGP", remainingMinor: 125000, installmentMinor: 12500, nextDateIso: "2027-01-06T00:00:00.000Z", state: "SCHEDULED" as const }),
  ]),
  holds: Object.freeze([
    Object.freeze({ id: "hd-rn-01", currency: "EGP", amountMinor: 90000, status: "HOLD_ACTIVE" as const, templateValidated: true, classKey: "classDispute" as const, reasonKey: "reasonDocs" as const, reviewDueIso: "2027-01-10T00:00:00.000Z" }),
    Object.freeze({ id: "hd-rn-02", currency: "EGP", amountMinor: 60000, status: "HOLD_REVIEW" as const, templateValidated: false, classKey: "classTiming" as const, reasonKey: "reasonWindow" as const, reviewDueIso: "2027-01-08T00:00:00.000Z" }),
  ]),
  statements: Object.freeze([
    Object.freeze({ id: "st-rn-01", periodKey: "2026-11", currency: "EGP", closingMinor: 240000 }),
  ]),
  messages: Object.freeze([
    Object.freeze({ id: "ms-rn-01", atIso: "2026-12-25T10:00:00.000Z", author: "FINANCE_OPS" as const, bodyKey: "msgDocs" as const }),
  ]),
});

const ni = (): PayActionResult => ({ ok: false, code: NOT_INTEGRATED_CODE });

export function createFixturePayRecoveryApi(snapshot: ProviderFinanceSnapshot = SYNTHETIC_PROVIDER_SNAPSHOT): PayRecoveryApi {
  return {
    getProviderSnapshot: async () => snapshot,
    downloadStatement: async () => ni(),
    submitDispute: async () => ni(),
    submitAppeal: async () => ni(),
  };
}

export function createNotIntegratedPayRecoveryApi(): PayRecoveryApi {
  return {
    getProviderSnapshot: async () => UNINTEGRATED_EMPTY_SNAPSHOT,
    downloadStatement: async () => ni(),
    submitDispute: async () => ni(),
    submitAppeal: async () => ni(),
  };
}
