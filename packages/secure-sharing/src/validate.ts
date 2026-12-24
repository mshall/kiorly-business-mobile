import { ShareError } from "./errors";
import { CHALLENGE_ID_RE, isShareId } from "./ids";
import { normalizeCode } from "./secret";
import type { MintResponse, RedeemResult, SharePreview, ShareCategory } from "./types";

const CATEGORIES: readonly ShareCategory[] = ["document", "report", "image", "other"];
const GRANT_RE = /^grt_[0-9a-hjkmnp-tv-z]{26}\.[0-9A-HJKMNP-TV-Z]{52}$/;
const bad = (): never => { throw new ShareError("SHARE_BAD_RESPONSE"); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
/** Exact key set: an unexpected field could carry content, so it is refused, never ignored. */
const exactKeys = (o: Record<string, unknown>, keys: readonly string[]): void => { const k = Object.keys(o); if (k.length !== keys.length || !keys.every((x) => Object.prototype.hasOwnProperty.call(o, x))) bad(); };
const posInt = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : bad() as never);

export function parsePreview(raw: unknown): SharePreview {
  if (!isObj(raw) || raw.v !== 1) return bad();
  if (raw.state === "unavailable") { exactKeys(raw, ["v", "state"]); return { state: "unavailable" }; }
  if (raw.state === "rate_limited") { exactKeys(raw, ["v", "state", "retryAfterSeconds"]); return { state: "rate_limited", retryAfterSeconds: posInt(raw.retryAfterSeconds) }; }
  if (raw.state !== "available") return bad();
  exactKeys(raw, ["v", "state", "category", "clinical", "requiresCode", "requiresVerification", "expiresAt"]);
  if (!CATEGORIES.includes(raw.category as ShareCategory) || typeof raw.clinical !== "boolean" || raw.requiresCode !== true || typeof raw.requiresVerification !== "boolean") return bad();
  // Clinical content without recipient verification is a server fault: never show a way in.
  if (raw.clinical && !raw.requiresVerification) return bad();
  return { state: "available", category: raw.category as ShareCategory, clinical: raw.clinical, requiresVerification: raw.requiresVerification, expiresAt: posInt(raw.expiresAt) };
}

/** Redeem and verify answers. The grant (a bearer secret) is returned beside the result so the caller can wrap it in a `SecretValue` at once. */
export function parseGrantResponse(raw: unknown, allowChallenge: boolean): { readonly result: RedeemResult; readonly grant: string | null } {
  if (!isObj(raw) || raw.v !== 1) return bad();
  switch (raw.status) {
    case "granted": {
      exactKeys(raw, ["v", "status", "grant", "expiresAt"]);
      if (typeof raw.grant !== "string" || !GRANT_RE.test(raw.grant)) return bad();
      return { result: { status: "granted", expiresAt: posInt(raw.expiresAt) }, grant: raw.grant };
    }
    case "verification_required": {
      if (!allowChallenge) return bad();
      exactKeys(raw, ["v", "status", "challengeId"]);
      if (typeof raw.challengeId !== "string" || !CHALLENGE_ID_RE.test(raw.challengeId)) return bad();
      return { result: { status: "verification_required", challengeId: raw.challengeId }, grant: null };
    }
    case "denied": exactKeys(raw, ["v", "status"]); return { result: { status: "denied" }, grant: null };
    case "disabled": exactKeys(raw, ["v", "status"]); return { result: { status: "disabled" }, grant: null };
    case "rate_limited": exactKeys(raw, ["v", "status", "retryAfterSeconds"]); return { result: { status: "rate_limited", retryAfterSeconds: posInt(raw.retryAfterSeconds) }, grant: null };
    default: return bad();
  }
}

export function parseMint(raw: unknown): MintResponse {
  if (!isObj(raw)) return bad();
  exactKeys(raw, ["shareId", "secret", "expiresAt", "maxAccesses", "requiresRecipientVerification"]);
  const code = normalizeCode(raw.secret);
  if (!isShareId(raw.shareId) || code === null || typeof raw.requiresRecipientVerification !== "boolean") return bad();
  return { shareId: raw.shareId, secret: code, expiresAt: posInt(raw.expiresAt), maxAccesses: posInt(raw.maxAccesses), requiresRecipientVerification: raw.requiresRecipientVerification };
}

export function parseRevoke(raw: unknown): true {
  if (!isObj(raw)) return bad();
  exactKeys(raw, ["v", "revoked"]);
  return raw.v === 1 && raw.revoked === true ? true : bad();
}
