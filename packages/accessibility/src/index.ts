// @kiorly/accessibility: pure TypeScript accessibility helpers (KUXF CAP-14). WCAG 2.2 AA behaviours as testable functions.
// No UI, no native module, no clock, no network, no storage, no runtime dependencies. Platform facts come in through ports with safe fallbacks.
export const ACCESSIBILITY_VERSION = "0.1.0";
export * from "./contrast";
export * from "./target";
export * from "./text-scale";
export * from "./announce";
export * from "./focus";
export * from "./prefs";
export * from "./images";
export * from "./i18n";
export * from "./flag";
