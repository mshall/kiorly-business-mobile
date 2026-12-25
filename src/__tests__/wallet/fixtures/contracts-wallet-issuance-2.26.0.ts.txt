// Wallet pass issuance vocabulary (contracts 2.23.0, additive; KUXF-WALLET-SIGN-1). Pure constants, types and one transition table: no signing, no key, no issuer, no I/O.
// Design: Clinic `_docs/kuxf/WALLET_AND_NATIVE_PLATFORM_DESIGN.md` sections 3 (templates), 4 (lifecycle), 5 (adapter contract). The engine that signs and stores state lives server side
// (shared backend component); this file is only the wire vocabulary every product, adapter and app agrees on. A pass carries an opaque revocable reference, never health or identity data.
// scripts/wallet-issuance-defs.mjs repeats the three closed lists below for the event schemas; test/wallet-issuance-2.23.test.ts asserts they stay equal.

export const WALLET_PASS_STATES = ["DRAFTED", "AUTHORIZED", "SIGNED", "DISTRIBUTED", "INSTALL_REPORTED", "ACTIVE", "UPDATED", "EXPIRED", "REVOKED", "REPLACED", "FAILED"] as const;
export type WalletPassState = (typeof WALLET_PASS_STATES)[number];
export const WALLET_TEMPLATE_IDS = ["patient_identity_ref", "passport_ref", "appointment", "membership", "loyalty", "provider_identification", "facility_access", "event_service", "queue_ticket"] as const;
export type WalletTemplateId = (typeof WALLET_TEMPLATE_IDS)[number];
export const WALLET_PROVIDER_IDS = ["apple", "google", "huawei", "fake"] as const;
export type WalletProviderId = (typeof WALLET_PROVIDER_IDS)[number];

/** Closed adapter result codes (design section 5). Provider error text is dropped; only the code is kept. */
export const WALLET_ERROR_CODES = ["UNSUPPORTED", "NOT_CONFIGURED", "RATE_LIMITED", "PROVIDER_REJECTED", "TRANSIENT", "INVALID"] as const;
export type WalletErrorCode = (typeof WALLET_ERROR_CODES)[number];
export type WalletResult<T> = { ok: true; value: T } | { ok: false; code: WalletErrorCode; reason?: string };

/** Kinds that are never eligible for a pass (carried from the Passport rules): anything with money or clinical context. */
export const WALLET_NEVER_ELIGIBLE = ["receipt", "payment_reference", "document", "insurance", "money", "clinical"] as const;

/** Evidence ladder for a support claim per platform x type x region cell (design section 11). Only the last step allows a production support statement. */
export const WALLET_EVIDENCE_LADDER = [
  "PLANNED", "BUILT", "FIXTURE_TESTED", "ADAPTER_BUILT", "ISSUER_CONFIGURED", "SIGNING_VERIFIED", "DEVICE_VERIFIED", "UPDATE_REVOKE_VERIFIED", "REGION_VERIFIED", "SUPPORT_CLAIMED",
] as const;
export type WalletEvidenceLevel = (typeof WALLET_EVIDENCE_LADDER)[number];

/**
 * Allowed lifecycle transitions (design section 4). REVOKED, EXPIRED, REPLACED and FAILED are terminal: a revoked pass is never reopened, a replacement is a new reference.
 * INSTALL_REPORTED is a client claim and only becomes ACTIVE on a provider-side signal or first barcode use, so DISTRIBUTED never goes straight to ACTIVE.
 */
export const WALLET_PASS_TRANSITIONS: Readonly<Record<WalletPassState, readonly WalletPassState[]>> = {
  DRAFTED: ["AUTHORIZED", "FAILED"],
  AUTHORIZED: ["SIGNED", "EXPIRED", "REVOKED", "FAILED"],
  SIGNED: ["DISTRIBUTED", "EXPIRED", "REVOKED", "FAILED"],
  DISTRIBUTED: ["INSTALL_REPORTED", "EXPIRED", "REVOKED", "FAILED"],
  INSTALL_REPORTED: ["ACTIVE", "EXPIRED", "REVOKED", "FAILED"],
  ACTIVE: ["UPDATED", "EXPIRED", "REVOKED", "REPLACED", "FAILED"],
  UPDATED: ["ACTIVE", "EXPIRED", "REVOKED", "REPLACED", "FAILED"],
  EXPIRED: [],
  REVOKED: [],
  REPLACED: [],
  FAILED: [],
};

export const canWalletTransition = (from: WalletPassState, to: WalletPassState): boolean => WALLET_PASS_TRANSITIONS[from]?.includes(to) ?? false;
export const isWalletTerminalState = (state: WalletPassState): boolean => WALLET_PASS_TRANSITIONS[state]?.length === 0;
