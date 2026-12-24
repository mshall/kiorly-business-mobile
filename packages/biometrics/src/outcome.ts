/**
 * Port for the platform biometric prompt (Expo `expo-local-authentication` today, others later).
 *
 * The port can only ever return an enumerated outcome. There is no field for a template, an image, a feature vector, a raw sensor value or a score:
 * the type has nowhere to put one, and `sanitizePromptOutcome` rebuilds every adapter answer from the allowlist so an adapter that leaks an extra field is stripped.
 */
export const PROMPT_OUTCOMES = ["SUCCESS", "CANCELLED", "FAILED", "LOCKOUT", "NOT_AVAILABLE", "NOT_ENROLLED", "ERROR"] as const;
export type PromptOutcomeCode = (typeof PROMPT_OUTCOMES)[number];
export interface PromptOutcome { readonly code: PromptOutcomeCode }

/** `STRONG` and `WEAK` follow the OS classes (Android Class 3 and Class 2); `DEVICE_CREDENTIAL` is passcode or pattern only. `UNKNOWN` is treated as the weakest usable class. */
export const BIOMETRIC_STRENGTHS = ["NONE", "DEVICE_CREDENTIAL", "WEAK", "STRONG", "UNKNOWN"] as const;
export type BiometricStrength = (typeof BIOMETRIC_STRENGTHS)[number];
export interface BiometricCapability {
  /** Hardware present and something is enrolled (biometric or device credential per `strength`). */
  readonly available: boolean;
  readonly strength: BiometricStrength;
}

export interface PromptRequest {
  /** i18n key of the prompt text (`biometrics.prompt.unlock`). The adapter resolves it; no free text and no patient data in a prompt. */
  readonly messageKey: string;
  /** Allow the OS device-credential fallback (passcode). Default true (matches the Business app today). */
  readonly allowDeviceCredential: boolean;
}

export interface BiometricPort {
  capability(): Promise<BiometricCapability>;
  prompt(req: PromptRequest): Promise<PromptOutcome>;
}

export const UNAVAILABLE_CAPABILITY: BiometricCapability = Object.freeze({ available: false, strength: "NONE" as const });

/** Rebuild an adapter answer from the allowlist. Unknown shape, unknown code or a thrown error becomes ERROR, never SUCCESS. */
export function sanitizePromptOutcome(raw: unknown): PromptOutcome {
  const code = typeof raw === "object" && raw !== null ? (raw as { code?: unknown }).code : undefined;
  return { code: typeof code === "string" && (PROMPT_OUTCOMES as readonly string[]).includes(code) ? (code as PromptOutcomeCode) : "ERROR" };
}

export function sanitizeCapability(raw: unknown): BiometricCapability {
  if (typeof raw !== "object" || raw === null) return UNAVAILABLE_CAPABILITY;
  const r = raw as { available?: unknown; strength?: unknown };
  const strength = typeof r.strength === "string" && (BIOMETRIC_STRENGTHS as readonly string[]).includes(r.strength) ? (r.strength as BiometricStrength) : "UNKNOWN";
  if (r.available !== true || strength === "NONE") return UNAVAILABLE_CAPABILITY;
  return { available: true, strength };
}

/** Wrap a port so every answer is sanitised and every throw is an ERROR / unavailable answer. The lock controller always uses a guarded port. */
export function guardPort(port: BiometricPort): BiometricPort {
  return {
    async capability() { try { return sanitizeCapability(await port.capability()); } catch { return UNAVAILABLE_CAPABILITY; } },
    async prompt(req) { try { return sanitizePromptOutcome(await port.prompt(req)); } catch { return { code: "ERROR" }; } },
  };
}
