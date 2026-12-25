export const DEVICE_CAPABILITIES_FLAG_KEY = "kuxf.device_capabilities" as const;
export const DEVICE_CAPABILITIES_VERSION = "0.1.0" as const;
export const isDeviceCapabilitiesEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
