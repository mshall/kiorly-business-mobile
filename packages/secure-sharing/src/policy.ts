import type { ShareScope } from "./types";

/** Mirrors `SHARE_POLICY` of the server entry (contract version 1); a test on each side pins the numbers. The server is authoritative: this copy only lets the UI refuse early and show the right limits. */
export const SHARE_POLICY = Object.freeze({
  minTtlSeconds: 60,
  general: Object.freeze({ defaultTtlSeconds: 24 * 3600, maxTtlSeconds: 72 * 3600, defaultMaxAccesses: 5, maxAccesses: 20 }),
  clinical: Object.freeze({ defaultTtlSeconds: 4 * 3600, maxTtlSeconds: 24 * 3600, defaultMaxAccesses: 3, maxAccesses: 5 }),
  maxFailedCodeAttempts: 5,
  grantTtlSeconds: 600,
  /** Crockford base32 characters of an access code (128 bits). */
  codeLength: 26,
});

export const scopePolicy = (s: ShareScope) => (s === "clinical" ? SHARE_POLICY.clinical : SHARE_POLICY.general);
