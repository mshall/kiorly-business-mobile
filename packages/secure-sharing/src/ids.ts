/** Share handle: public, non-secret, unguessable (`shr_` + 26 Crockford base32 chars, lower case). Also a valid opaque id for the deep-links route table. */
export const SHARE_ID_RE = /^shr_[0-9a-hjkmnp-tv-z]{26}$/;
export const isShareId = (v: unknown): v is string => typeof v === "string" && SHARE_ID_RE.test(v);
/** Challenge id of the recipient verification step. */
export const CHALLENGE_ID_RE = /^grt_[0-9a-hjkmnp-tv-z]{26}$/;
export const OPAQUE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
export const isOpaqueId = (v: unknown): v is string => typeof v === "string" && OPAQUE_ID_RE.test(v);
