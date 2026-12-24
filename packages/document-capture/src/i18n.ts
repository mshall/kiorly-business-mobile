import { CAPTURE_ERROR_CODES, type CaptureErrorCode } from "./errors";
export const CAPTURE_LOCALES = ["ar", "en", "fr", "es"] as const;
export const RTL_LOCALES: readonly string[] = ["ar"];
export const isRtl = (l: string) => RTL_LOCALES.includes(l);

/** String keys every locale must provide before the SDK UI ships. The test fails if a key is added here without all four translations in `strings.ts`. */
const BASE_STRING_KEYS = [
  "documentCapture.scan", "documentCapture.import", "documentCapture.retake", "documentCapture.cancel", "documentCapture.addPage", "documentCapture.removePage",
  "documentCapture.done", "documentCapture.preview", "documentCapture.pageOf", "documentCapture.quality.ACCEPTABLE", "documentCapture.quality.WARNING",
  "documentCapture.quality.UNACCEPTABLE", "documentCapture.quality.UNSUPPORTED", "documentCapture.permission.camera", "documentCapture.unavailable",
  // 0.3.0: the line shown wherever a clinical original is captured or reviewed, and the live camera (desktop web) wording
  "documentCapture.clinicalOriginalNotice",
  "documentCapture.camera.title", "documentCapture.camera.take", "documentCapture.camera.use", "documentCapture.camera.starting", "documentCapture.camera.reviewHint",
] as const;
/** One string per error code: `CaptureError.messageKey` is `documentCapture.error.<CODE>`. */
export type CaptureErrorStringKey = `documentCapture.error.${CaptureErrorCode}`;
export const CAPTURE_ERROR_STRING_KEYS: readonly CaptureErrorStringKey[] = CAPTURE_ERROR_CODES.map((c): CaptureErrorStringKey => `documentCapture.error.${c}`);
export type CaptureStringKey = (typeof BASE_STRING_KEYS)[number] | CaptureErrorStringKey;
export const CAPTURE_STRING_KEYS: readonly CaptureStringKey[] = [...BASE_STRING_KEYS, ...CAPTURE_ERROR_STRING_KEYS];

/** Accessibility contract for the SDK UI: every control has an accessible name from a string key; focus order follows reading order in RTL; no state is colour only. */
export const A11Y_REQUIREMENTS = ["ACCESSIBLE_NAME_ON_EVERY_CONTROL", "QUALITY_STATE_NOT_COLOUR_ONLY", "RTL_MIRRORS_LAYOUT_NOT_DOCUMENT_IMAGE", "TOUCH_TARGET_44PT", "SCREEN_READER_ANNOUNCES_PAGE_COUNT"] as const;
