/**
 * @kiorly/document-capture Android adapter (Google ML Kit Document Scanner). GOOGLE/PLAY-GMS BUILDS ONLY.
 * Import this entry only from a flavour wiring file that is part of the play-gms build. Core and the Huawei / App Store / web builds must never import it
 * (guard test: src/__tests__/document-capture/android-isolation.test.ts).
 */
export { androidMlkitEntry, registerAndroidMlkit } from "./entry";
export { AndroidMlkitAdapter, createAndroidMlkitAdapter, ANDROID_MLKIT_MANIFEST, importMimeTypesFor, isPrivateTempUri } from "./adapter";
export type { AndroidMlkitConfig, ComponentState, PrepareResult } from "./adapter";
export { capabilitiesOf, readinessOf, percentOf, MIN_RAM_BYTES, HARD_FLOOR_RAM_BYTES, MIN_API_LEVEL, MAX_PAGES } from "./availability";
export { DEFAULT_SCANNER_MODE, scannerModeFor, declaredTransforms } from "./scanner-mode";
export { ANDROID_STRINGS, ANDROID_STRING_KEYS, androidString } from "./strings";
export type { AndroidStringKey } from "./strings";
export type { KiorlyDocumentCaptureNative, NativeProbe } from "./native";
