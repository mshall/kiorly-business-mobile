import type { ServerAssurance, StepUpMethod } from "../assurance";

/**
 * Step-up wire shapes, as the client understands them. Everything the server sends is `unknown` until `parseChallenge` / `parseVerdict` accept it.
 * The contract proposal for the backend owner is in Clinic `_docs/agent-mailbox` (REQUEST from W370): the client never decides, it relays a challenge and
 * a server-verified verdict.
 */
export interface StepUpRequirement {
  /** Closed vocabulary owned by the server (for example `payout.change`, `staff.role.grant`). Lower-case dotted token. */
  readonly purpose: string;
  /** The lowest server-verified level the action accepts. DEVICE_LOCAL cannot be named here: the type has no such member. */
  readonly minAssurance: ServerAssurance;
  /** The grant must be this recent, in seconds (1 to 900). */
  readonly maxAgeSeconds: number;
}

export interface StepUpChallenge {
  readonly challengeId: string;
  readonly purpose: string;
  /** What the server will require. May be higher than the client asked for; never lower. */
  readonly minAssurance: ServerAssurance;
  readonly allowedMethods: readonly StepUpMethod[];
  /** Server nonce (base64url) the assertion must be bound to. */
  readonly nonce: string;
  /** Seconds the challenge is valid, counted by the client from the moment it received it (no clock-skew dependence). */
  readonly ttlSeconds: number;
  /** Opaque WebAuthn `PublicKeyCredentialRequestOptions` JSON for the PASSKEY method. The package never parses it. */
  readonly passkeyRequestOptionsJson?: string;
}

export interface StepUpAssertion {
  readonly challengeId: string;
  readonly method: StepUpMethod;
  /** Opaque, produced by the passkey client or the privileged MFA pool client. Never logged, never stored, never a biometric template (a passkey assertion is a signature). */
  readonly response: string;
}

/** What the server answered after verifying the assertion. Only a parsed, matching verdict can mint a grant. */
export interface StepUpVerdict {
  readonly challengeId: string;
  readonly purpose: string;
  readonly method: StepUpMethod;
  readonly assurance: ServerAssurance;
  readonly ttlSeconds: number;
  /** Server-signed step-up proof the client attaches to the protected request; the server verifies it again. Opaque here. */
  readonly proof: string;
}

export const STEP_UP_DENIAL_CODES = [
  "INVALID_REQUIREMENT", "NOT_AVAILABLE", "CANCELLED", "CHALLENGE_FAILED", "CHALLENGE_INVALID", "CHALLENGE_EXPIRED", "ASSERTION_FAILED", "VERIFY_FAILED",
  "VERDICT_INVALID", "VERDICT_REJECTED", "VERDICT_MISMATCH", "ASSURANCE_TOO_LOW", "TIMEOUT",
] as const;
export type StepUpDenialCode = (typeof STEP_UP_DENIAL_CODES)[number];
