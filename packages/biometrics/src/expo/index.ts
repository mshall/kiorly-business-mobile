import { UNAVAILABLE_CAPABILITY, type BiometricCapability, type BiometricPort, type PromptOutcome, type PromptOutcomeCode, type PromptRequest } from "../outcome";

/**
 * Adapter over `expo-local-authentication`, written against a structural type so this package has no dependency and imports nothing native.
 * The app passes the module in (`createExpoBiometricPort(await import("expo-local-authentication"), resolveMessage)`), which also makes the native load lazy.
 *
 * It maps the library's result to an enumerated outcome and drops everything else. The library returns success or an error code only, never biometric data.
 * Behaviour on real devices is UNVERIFIED (no device evidence in this package; see the device test script in the README).
 */
export interface ExpoLocalAuthLike {
  hasHardwareAsync(): Promise<boolean>;
  isEnrolledAsync(): Promise<boolean>;
  /** Optional: `SecurityLevel` NONE 0, SECRET 1, BIOMETRIC_WEAK 2, BIOMETRIC_STRONG 3. */
  getEnrolledLevelAsync?(): Promise<number>;
  authenticateAsync(options: { promptMessage?: string; cancelLabel?: string; disableDeviceFallback?: boolean }): Promise<{ success: boolean; error?: string }>;
}

const ERROR_MAP: Readonly<Record<string, PromptOutcomeCode>> = {
  user_cancel: "CANCELLED", system_cancel: "CANCELLED", app_cancel: "CANCELLED", user_fallback: "CANCELLED",
  authentication_failed: "FAILED", timeout: "FAILED", unable_to_process: "FAILED",
  lockout: "LOCKOUT",
  not_enrolled: "NOT_ENROLLED", passcode_not_set: "NOT_ENROLLED",
  not_available: "NOT_AVAILABLE", biometric_unavailable: "NOT_AVAILABLE",
};

export function mapExpoResult(r: unknown): PromptOutcome {
  const o = typeof r === "object" && r !== null ? (r as { success?: unknown; error?: unknown }) : null;
  if (!o) return { code: "ERROR" };
  if (o.success === true) return { code: "SUCCESS" };
  return { code: (typeof o.error === "string" && ERROR_MAP[o.error]) || "FAILED" };
}

export function createExpoBiometricPort(mod: ExpoLocalAuthLike, resolveMessage: (key: string) => string, isWeb = false): BiometricPort {
  return {
    async capability(): Promise<BiometricCapability> {
      if (isWeb) return UNAVAILABLE_CAPABILITY;
      try {
        if (!(await mod.hasHardwareAsync()) || !(await mod.isEnrolledAsync())) return UNAVAILABLE_CAPABILITY;
        if (!mod.getEnrolledLevelAsync) return { available: true, strength: "UNKNOWN" };
        const level = await mod.getEnrolledLevelAsync();
        if (level === 3) return { available: true, strength: "STRONG" };
        if (level === 2) return { available: true, strength: "WEAK" };
        if (level === 1) return { available: true, strength: "DEVICE_CREDENTIAL" };
        return level === 0 ? UNAVAILABLE_CAPABILITY : { available: true, strength: "UNKNOWN" };
      } catch { return UNAVAILABLE_CAPABILITY; }
    },
    async prompt(req: PromptRequest): Promise<PromptOutcome> {
      if (isWeb) return { code: "NOT_AVAILABLE" };
      try { return mapExpoResult(await mod.authenticateAsync({ promptMessage: resolveMessage(req.messageKey), disableDeviceFallback: !req.allowDeviceCredential })); }
      catch { return { code: "ERROR" }; }
    },
  };
}
