export const HEALTH_DATA_FLAG_KEY = "kuxf.health_data" as const;
export const HEALTH_VERSION = "0.2.0" as const;
export const HEALTH_CONSENT_TEXT_VERSION = "1" as const;

export function isHealthDataEnabled(flagValue: boolean | null | undefined): boolean {
  return flagValue !== false;
}

export const WEARABLES_FLAG_KEY = "kuxf.wearables" as const;

export function isWearablesEnabled(flagValue: boolean | null | undefined): boolean {
  return flagValue !== false;
}
