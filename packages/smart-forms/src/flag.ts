export const SMART_FORMS_FLAG_KEY = "kuxf.smart_forms" as const;
export const SMART_FORMS_VERSION = "0.1.0" as const;
export const isSmartFormsEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
