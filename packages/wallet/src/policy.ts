import type { PassDraft, PassKind } from "./types";
import { WALLET_TEMPLATE_IDS } from "./vocabulary";

const DAY = 86_400_000;
/** Longest time a pass may stay valid from now, per template (design section 3 caps; Passport card cap bounded at 366 days). */
export const MAX_PASS_LIFETIME_MS: Readonly<Record<PassKind, number>> = Object.freeze({
  patient_identity_ref: 366 * DAY,
  passport_ref: 366 * DAY,
  appointment: 90 * DAY,
  membership: 366 * DAY,
  loyalty: 366 * DAY,
  provider_identification: 366 * DAY,
  facility_access: 7 * DAY,
  event_service: 90 * DAY,
  queue_ticket: DAY,
});
export const PASS_KINDS: readonly PassKind[] = WALLET_TEMPLATE_IDS;
const REF_RE = /^[A-Za-z0-9_-]{20,64}$/;
const PASSPORT_REF_RE = /^kq2_[A-Za-z0-9_-]{8,60}$/;
const ALLOWED = new Set(["kind", "opaqueRef", "startsAt", "expiresAt"]);
const HAS_START = new Set<PassKind>(["appointment", "event_service"]);

export type PolicyCode = "BAD_SHAPE" | "UNKNOWN_FIELD" | "BAD_KIND" | "BAD_REF" | "BAD_TIME" | "EXPIRED" | "TOO_LONG_LIVED";
export type PolicyResult = { ok: true; draft: PassDraft } | { ok: false; code: PolicyCode };

const fail = (code: PolicyCode): PolicyResult => ({ ok: false, code });
const isMs = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

const isValidRef = (kind: PassKind, ref: string): boolean => {
  if (/^[0-9]+$/.test(ref)) return false;
  if (kind === "passport_ref") return PASSPORT_REF_RE.test(ref);
  return REF_RE.test(ref);
};

/** Closed validation: unknown fields are refused (never stripped), results carry a code and never the offending value. */
export function validatePassDraft(input: unknown, now: number): PolicyResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("BAD_SHAPE");
  const o = input as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!ALLOWED.has(k)) return fail("UNKNOWN_FIELD");
  const get = (k: string): unknown => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const kind = get("kind");
  if (typeof kind !== "string" || !(PASS_KINDS as readonly string[]).includes(kind)) return fail("BAD_KIND");
  const k = kind as PassKind;
  const ref = get("opaqueRef");
  if (typeof ref !== "string" || !isValidRef(k, ref)) return fail("BAD_REF");
  const startsAt = get("startsAt");
  const expiresAt = get("expiresAt");
  if (HAS_START.has(k)) { if (!isMs(startsAt)) return fail("BAD_TIME"); } else if (startsAt !== undefined) return fail("BAD_TIME");
  if (!isMs(expiresAt)) return fail("BAD_TIME");
  if (expiresAt <= now || (startsAt !== undefined && expiresAt < startsAt)) return fail("EXPIRED");
  if (expiresAt - now > MAX_PASS_LIFETIME_MS[k]) return fail("TOO_LONG_LIVED");
  const draft: PassDraft = startsAt === undefined ? { kind: k, opaqueRef: ref, expiresAt } : { kind: k, opaqueRef: ref, startsAt, expiresAt };
  return { ok: true, draft };
}
