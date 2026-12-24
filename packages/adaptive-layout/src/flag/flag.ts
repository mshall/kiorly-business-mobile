/** Kill switch registered in the contracts flag catalogue. Default ON: only an explicit `false` disables, a missing value means ON. OFF makes callers keep their existing phone layout; no content is hidden. */
export const ADAPTIVE_LAYOUT_FLAG_KEY = "kuxf.adaptive_layout" as const;
export const isAdaptiveLayoutEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
