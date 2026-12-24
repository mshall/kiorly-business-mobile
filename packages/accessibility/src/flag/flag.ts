/** Kill switch registered in the contracts flag catalogue. Default ON: only an explicit `false` disables, a missing value means ON. OFF makes callers keep their existing behaviour; it never removes a label the app already has. */
export const ACCESSIBILITY_FLAG_KEY = "kuxf.accessibility" as const;
export const isAccessibilityEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
