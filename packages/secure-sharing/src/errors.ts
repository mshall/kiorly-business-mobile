import type { ShareLocale } from "./types";

export type ShareMessageKey =
  | "share.created" | "share.secret_once" | "share.sheet_message" | "share.revoked" | "share.revoke_failed" | "share.unavailable" | "share.code_prompt" | "share.code_wrong"
  | "share.rate_limited" | "share.verification_required" | "share.verification_failed" | "share.granted" | "share.disabled" | "share.ttl_invalid" | "share.recipient_required"
  | "share.error_generic";

export type ShareErrorCode =
  | "SHARE_DISABLED" | "SHARE_INVALID_REQUEST" | "SHARE_TTL_INVALID" | "SHARE_ACCESS_LIMIT_INVALID" | "SHARE_RECIPIENT_REQUIRED" | "SHARE_BAD_RESPONSE" | "SHARE_LINK_INVALID"
  | "SHARE_SECRET_CONSUMED" | "SHARE_TRANSPORT_FAILED";

const KEY_OF: Readonly<Record<ShareErrorCode, ShareMessageKey>> = {
  SHARE_DISABLED: "share.disabled", SHARE_INVALID_REQUEST: "share.error_generic", SHARE_TTL_INVALID: "share.ttl_invalid", SHARE_ACCESS_LIMIT_INVALID: "share.ttl_invalid",
  SHARE_RECIPIENT_REQUIRED: "share.recipient_required", SHARE_BAD_RESPONSE: "share.error_generic", SHARE_LINK_INVALID: "share.error_generic", SHARE_SECRET_CONSUMED: "share.error_generic", SHARE_TRANSPORT_FAILED: "share.error_generic",
};

/** Typed refusal. The message is the code only: it never carries a value, an id, a code or a response body. */
export class ShareError extends Error {
  readonly messageKey: ShareMessageKey;
  constructor(readonly code: ShareErrorCode) { super(code); this.name = "ShareError"; this.messageKey = KEY_OF[code]; }
}
export const isShareError = (e: unknown): e is ShareError => e instanceof ShareError;
export type { ShareLocale };
