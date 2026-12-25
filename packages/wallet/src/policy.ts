import type { PassDraft, PassKind } from "./types";

const DAY = 86_400_000;
/** Longest time a pass may stay valid from now, per kind. */
export const MAX_PASS_LIFETIME_MS: Readonly<Record<PassKind, number>> = Object.freeze({ appointment: 90 * DAY, queue_ticket: DAY, membership: 366 * DAY });
export const PASS_KINDS: readonly PassKind[] = ["appointment", "queue_ticket", "membership"];
const REF_RE = /^[A-Za-z0-9_-]{20,64}$/;
const ALLOWED = new Set(["kind", "opaqueRef", "startsAt", "expiresAt"]);

export type PolicyCode = "BAD_SHAPE" | "UNKNOWN_FIELD" | "BAD_KIND" | "BAD_REF" | "BAD_TIME" | "EXPIRED" | "TOO_LONG_LIVED";
export type PolicyResult = { ok: true; draft: PassDraft } | { ok: false; code: PolicyCode };

const fail = (code: PolicyCode): PolicyResult => ({ ok: false, code });
const isMs = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Closed validation: unknown fields are refused (never stripped), results carry a code and never the offending value. */
export function validatePassDraft(input: unknown, now: number): PolicyResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("BAD_SHAPE");
  const o = input as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!ALLOWED.has(k)) return fail("UNKNOWN_FIELD");
  const get = (k: string): unknown => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const kind = get("kind");
  if (typeof kind !== "string" || !PASS_KINDS.includes(kind as PassKind)) return fail("BAD_KIND");
  const ref = get("opaqueRef");
  if (typeof ref !== "string" || !REF_RE.test(ref) || /^[0-9]+$/.test(ref)) return fail("BAD_REF");
  const startsAt = get("startsAt");
  const expiresAt = get("expiresAt");
  if (kind === "appointment") { if (!isMs(startsAt)) return fail("BAD_TIME"); } else if (startsAt !== undefined) return fail("BAD_TIME");
  if (!isMs(expiresAt)) return fail("BAD_TIME");
  if (expiresAt <= now || (startsAt !== undefined && expiresAt < startsAt)) return fail("EXPIRED");
  if (expiresAt - now > MAX_PASS_LIFETIME_MS[kind as PassKind]) return fail("TOO_LONG_LIVED");
  const draft: PassDraft = startsAt === undefined ? { kind: kind as PassKind, opaqueRef: ref, expiresAt } : { kind: kind as PassKind, opaqueRef: ref, startsAt, expiresAt };
  return { ok: true, draft };
}
