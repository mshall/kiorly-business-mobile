/**
 * @kiorly/media-optimization: photo size and quality policy for uploads (CAP-06) for the Kiorly staff and patient apps. Pure TypeScript, zero runtime dependencies, no native module, no React Native or DOM import.
 * The native image encoder is an injected port. Policy: fixed edge, quality and byte budgets per class, lower-only network caps, metadata (GPS, EXIF) always stripped with orientation applied, a bounded step-down loop,
 * and an explicit refusal to touch clinical originals or unknown classes. Paper documents belong to `@kiorly/document-capture`, not here. Where the encoder is missing the result is `unsupported`; support is never faked.
 */
export { MEDIA_FLAG_KEY, MEDIA_VERSION, isMediaOptimizationEnabled } from "./flag";
export * from "./types";
export { MEDIA_CLASSES, MEDIA_PROFILES, MAX_ATTEMPTS, MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS, HARD_CAP_FACTOR, validateInput, planOptimization } from "./policy";
export type { MediaProfile, Plan, Validation } from "./policy";
export { optimizeImage } from "./optimize";
export { MEDIA_LOCALES, MEDIA_MESSAGES, MEDIA_MESSAGE_KEYS, MEDIA_STRING_REVIEW_STATUS, mediaString, messageForResult } from "./messages";
export type { MediaMessageKey } from "./messages";
