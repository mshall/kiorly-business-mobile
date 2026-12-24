export const BIOMETRICS_LOCALES = ["ar", "en", "fr", "es"] as const;
export type BiometricsLocale = (typeof BIOMETRICS_LOCALES)[number];
export const RTL_LOCALES: readonly string[] = ["ar"];
export const isRtl = (l: string): boolean => RTL_LOCALES.includes(l);

/** Every key must exist in all four locales (a test fails otherwise). Wording never mentions "biometric data"; the lock and step-up are described by what they do. */
export const BIOMETRICS_STRING_KEYS = [
  "biometrics.prompt.unlock", "biometrics.prompt.confirm",
  "biometrics.lock.title", "biometrics.lock.body", "biometrics.lock.unlock", "biometrics.lock.tryAgain", "biometrics.lock.lockedOut", "biometrics.lock.unavailable", "biometrics.lock.signInAgain",
  "biometrics.settings.enable", "biometrics.settings.enableHelp", "biometrics.settings.notAvailable", "biometrics.settings.grace", "biometrics.settings.graceNow", "biometrics.settings.graceSeconds",
  "biometrics.stepUp.title", "biometrics.stepUp.body", "biometrics.stepUp.usePasskey", "biometrics.stepUp.useSecurityCode", "biometrics.stepUp.verifying",
  "biometrics.stepUp.deviceUnlockNotEnough", "biometrics.stepUp.denied", "biometrics.stepUp.expired", "biometrics.stepUp.unavailable", "biometrics.stepUp.cancelled",
] as const;
export type BiometricsStringKey = (typeof BIOMETRICS_STRING_KEYS)[number];

/** Accessibility contract for any UI built on these strings (the package ships no UI). */
export const A11Y_REQUIREMENTS = ["ACCESSIBLE_NAME_ON_EVERY_CONTROL", "STATE_NOT_COLOUR_ONLY", "LOCK_SCREEN_ANNOUNCED_TO_SCREEN_READER", "RTL_MIRRORS_LAYOUT", "TOUCH_TARGET_44PT", "NO_SENSITIVE_TEXT_ON_LOCK_SCREEN"] as const;
