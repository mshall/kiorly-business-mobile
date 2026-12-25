export const WALLET_PASS_STATES = ["DRAFTED", "AUTHORIZED", "SIGNED", "DISTRIBUTED", "INSTALL_REPORTED", "ACTIVE", "UPDATED", "EXPIRED", "REVOKED", "REPLACED", "FAILED"] as const;
export type WalletPassState = (typeof WALLET_PASS_STATES)[number];

export const WALLET_TEMPLATE_IDS = ["patient_identity_ref", "passport_ref", "appointment", "membership", "loyalty", "provider_identification", "facility_access", "event_service", "queue_ticket"] as const;
export type WalletTemplateId = (typeof WALLET_TEMPLATE_IDS)[number];

export const WALLET_ERROR_CODES = ["UNSUPPORTED", "NOT_CONFIGURED", "RATE_LIMITED", "PROVIDER_REJECTED", "TRANSIENT", "INVALID"] as const;
export type WalletErrorCode = (typeof WALLET_ERROR_CODES)[number];

export const WALLET_NEVER_ELIGIBLE = ["receipt", "payment_reference", "document", "insurance", "money", "clinical"] as const;

export const WALLET_PASS_TRANSITIONS: Readonly<Record<WalletPassState, readonly WalletPassState[]>> = Object.freeze({
  DRAFTED: Object.freeze(["AUTHORIZED", "FAILED"] as const),
  AUTHORIZED: Object.freeze(["SIGNED", "EXPIRED", "REVOKED", "FAILED"] as const),
  SIGNED: Object.freeze(["DISTRIBUTED", "EXPIRED", "REVOKED", "FAILED"] as const),
  DISTRIBUTED: Object.freeze(["INSTALL_REPORTED", "EXPIRED", "REVOKED", "FAILED"] as const),
  INSTALL_REPORTED: Object.freeze(["ACTIVE", "EXPIRED", "REVOKED", "FAILED"] as const),
  ACTIVE: Object.freeze(["UPDATED", "EXPIRED", "REVOKED", "REPLACED", "FAILED"] as const),
  UPDATED: Object.freeze(["ACTIVE", "EXPIRED", "REVOKED", "REPLACED", "FAILED"] as const),
  EXPIRED: Object.freeze([] as const),
  REVOKED: Object.freeze([] as const),
  REPLACED: Object.freeze([] as const),
  FAILED: Object.freeze([] as const),
});

export const canWalletTransition = (from: WalletPassState | string, to: WalletPassState | string): boolean => {
  const list = (WALLET_PASS_TRANSITIONS as Record<string, readonly string[] | undefined>)[from];
  return list ? list.includes(to) : false;
};

export const isWalletTerminalState = (state: WalletPassState | string): boolean => {
  const list = (WALLET_PASS_TRANSITIONS as Record<string, readonly string[] | undefined>)[state];
  return list ? list.length === 0 : false;
};
