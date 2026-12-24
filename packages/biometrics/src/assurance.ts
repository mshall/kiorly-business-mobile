/**
 * Assurance levels.
 *
 * Two families that never mix:
 *  - `DEVICE_LOCAL`: the OS biometric or device-credential prompt. It proves that someone who can unlock this phone is holding it. It is a SCREEN LOCK over an already
 *    authenticated server session. It is not authentication and it can never satisfy a step-up requirement.
 *  - server-verified levels: reported by the server after it verified a passkey (WebAuthn) assertion or a privileged-pool MFA response. Only these can satisfy a step-up.
 *
 * The rank order of server levels is a client-side convenience for comparing what the SERVER states. The server decides and re-checks every protected action.
 */
export const SERVER_ASSURANCE_LEVELS = ["PASSKEY_UP", "PASSKEY_UV", "PRIVILEGED_MFA"] as const;
/** PASSKEY_UP: passkey assertion with user presence. PASSKEY_UV: passkey assertion with user verification. PRIVILEGED_MFA: the privileged staff pool with required MFA. */
export type ServerAssurance = (typeof SERVER_ASSURANCE_LEVELS)[number];
export type AssuranceLevel = "DEVICE_LOCAL" | ServerAssurance;

export const STEP_UP_METHODS = ["PASSKEY", "PRIVILEGED_MFA"] as const;
export type StepUpMethod = (typeof STEP_UP_METHODS)[number];

const RANK: Readonly<Record<ServerAssurance, number>> = { PASSKEY_UP: 1, PASSKEY_UV: 2, PRIVILEGED_MFA: 3 };

export const isServerAssurance = (v: unknown): v is ServerAssurance => typeof v === "string" && (SERVER_ASSURANCE_LEVELS as readonly string[]).includes(v);
export const isStepUpMethod = (v: unknown): v is StepUpMethod => typeof v === "string" && (STEP_UP_METHODS as readonly string[]).includes(v);

/** True only for a server level at or above `min`. Anything else (including DEVICE_LOCAL, unknown strings, undefined) is false: fail closed. */
export function meetsAssurance(actual: unknown, min: unknown): boolean {
  if (!isServerAssurance(actual) || !isServerAssurance(min)) return false;
  return RANK[actual] >= RANK[min];
}

/** The methods that can produce each level. A server verdict that pairs a method with a level it cannot produce is rejected. */
export const METHOD_LEVELS: Readonly<Record<StepUpMethod, readonly ServerAssurance[]>> = {
  PASSKEY: ["PASSKEY_UP", "PASSKEY_UV"],
  PRIVILEGED_MFA: ["PRIVILEGED_MFA"],
};
