import { fail } from "./errors";

/** Field validators. A receipt holds opaque identifiers and enumerated codes only: there is no free-text field, so no name, note, diagnosis or phone number can be put in one. */
export const CONSENT_LOCALES = ["ar", "en", "fr", "es"] as const;
export type ConsentLocale = (typeof CONSENT_LOCALES)[number];
export const isConsentLocale = (v: unknown): v is ConsentLocale => typeof v === "string" && (CONSENT_LOCALES as readonly string[]).includes(v);

const OPAQUE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$/;
/** Opaque id: 8 to 128 characters of letters, digits and `_ . : -`. Rejects e-mail-like text and strings made only of digits and separators (phone and national-id shapes) unless they are in UUID layout. Never derive an id from a name or a number a person knows. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isOpaqueId = (v: unknown): v is string => typeof v === "string" && OPAQUE_ID.test(v) && (!/^[0-9.:-]+$/.test(v) || UUID.test(v));
export const opaqueId = (v: unknown): string => (isOpaqueId(v) ? v : fail("ID_INVALID"));

const PURPOSE = /^[A-Z][A-Z0-9_]{1,63}$/;
export const purposeKey = (v: unknown): string => (typeof v === "string" && PURPOSE.test(v) ? v : fail("FIELD_INVALID"));
const SCOPE = /^[A-Za-z][A-Za-z0-9_.]{1,47}$/;
export function scopeList(v: readonly string[] | undefined): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 16) return fail("FIELD_INVALID");
  for (const s of v) if (typeof s !== "string" || !SCOPE.test(s)) return fail("FIELD_INVALID");
  return [...new Set(v)].sort();
}
const DOC_ID = /^[A-Za-z][A-Za-z0-9._-]{1,63}$/;
const DOC_VERSION = /^[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/;
export const documentId = (v: unknown): string => (typeof v === "string" && DOC_ID.test(v) ? v : fail("FIELD_INVALID"));
export const documentVersion = (v: unknown): string => (typeof v === "string" && DOC_VERSION.test(v) ? v : fail("FIELD_INVALID"));
export const SHA256_HEX = /^[0-9a-f]{64}$/;
export const hashHex = (v: unknown): string => (typeof v === "string" && SHA256_HEX.test(v) ? v : fail("FIELD_INVALID"));

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export function isoTime(ms: unknown): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0 || ms > 8.64e15 || !Number.isInteger(ms)) return fail("TIME_INVALID");
  const s = new Date(ms).toISOString();
  return ISO.test(s) ? s : fail("TIME_INVALID");
}
export function parseIso(s: unknown): number {
  if (typeof s !== "string" || !ISO.test(s)) return fail("TIME_INVALID");
  const ms = Date.parse(s);
  return Number.isFinite(ms) && new Date(ms).toISOString() === s ? ms : fail("TIME_INVALID");
}

/** Who acted. SUBJECT signs for themself, GUARDIAN signs on behalf of the subject, STAFF may only appear on a withdrawal the subject asked staff to record. */
export const PARTY_ROLES = ["SUBJECT", "GUARDIAN", "STAFF"] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];
export interface Party { role: PartyRole; ref: string }
export function party(v: Party, allowed: readonly PartyRole[]): Party {
  if (!v || !allowed.includes(v.role)) return fail("FIELD_INVALID");
  return { role: v.role, ref: opaqueId(v.ref) };
}
