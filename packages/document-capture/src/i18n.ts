export const CAPTURE_LOCALES = ["ar", "en", "fr", "es"] as const;
export const RTL_LOCALES: readonly string[] = ["ar"];
export const isRtl = (l: string) => RTL_LOCALES.includes(l);

/** String keys every locale must provide before the SDK UI ships. The test below fails if a key is added here without all four translations in `strings.ts`. */
export const CAPTURE_STRING_KEYS = [
  "documentCapture.scan", "documentCapture.import", "documentCapture.retake", "documentCapture.cancel", "documentCapture.addPage", "documentCapture.removePage",
  "documentCapture.done", "documentCapture.preview", "documentCapture.pageOf", "documentCapture.quality.ACCEPTABLE", "documentCapture.quality.WARNING",
  "documentCapture.quality.UNACCEPTABLE", "documentCapture.quality.UNSUPPORTED", "documentCapture.permission.camera", "documentCapture.unavailable",
] as const;
export type CaptureStringKey = (typeof CAPTURE_STRING_KEYS)[number];

/** Accessibility contract for the SDK UI: every control has an accessible name from a string key; focus order follows reading order in RTL; no state is colour only. */
export const A11Y_REQUIREMENTS = ["ACCESSIBLE_NAME_ON_EVERY_CONTROL", "QUALITY_STATE_NOT_COLOUR_ONLY", "RTL_MIRRORS_LAYOUT_NOT_DOCUMENT_IMAGE", "TOUCH_TARGET_44PT", "SCREEN_READER_ANNOUNCES_PAGE_COUNT"] as const;
