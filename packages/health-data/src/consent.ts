import { CONSENT_PURPOSES, HEALTH_TYPES } from "./types";
import type { ConsentPlanItem, ConsentPurpose, HealthType, InvalidConsentReason } from "./types";
import { healthMessage } from "./messages";

export type ConsentPlanResult =
  | { readonly status: "ok"; readonly items: ConsentPlanItem[] }
  | { readonly status: "invalid"; readonly reason: InvalidConsentReason };

const isPurpose = (v: unknown): v is ConsentPurpose => typeof v === "string" && (CONSENT_PURPOSES as readonly string[]).includes(v);
export const isHealthType = (v: unknown): v is HealthType => typeof v === "string" && (HEALTH_TYPES as readonly string[]).includes(v);

/** Pure minimum-necessary planner: dedupes requested types in input order and never adds unrequested types. */
export function planConsent(types: unknown, purpose: unknown): ConsentPlanResult {
  if (!Array.isArray(types)) return { status: "invalid", reason: "unknown_type" };
  if (!isPurpose(purpose)) return { status: "invalid", reason: "unknown_purpose" };
  if (types.length === 0) return { status: "invalid", reason: "empty_types" };
  const seen = new Set<HealthType>();
  const ordered: HealthType[] = [];
  for (const t of types) {
    if (!isHealthType(t)) return { status: "invalid", reason: "unknown_type" };
    if (!seen.has(t)) { seen.add(t); ordered.push(t); }
  }
  return {
    status: "ok",
    items: ordered.map((type) => ({ type, purpose, messageKey: `health.purpose.${purpose}.${type}` })),
  };
}

export function consentPurposeText(locale: string, type: HealthType, purpose: ConsentPurpose): string {
  const label = healthMessage(locale, `type.${type}` as Parameters<typeof healthMessage>[1]);
  const frame = healthMessage(locale, `purpose.${purpose}` as Parameters<typeof healthMessage>[1]);
  return frame.replace("{item}", label);
}
