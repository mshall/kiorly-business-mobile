// @kiorly/adaptive-layout: pure TypeScript adaptive layout decisions (KUXF CAP-15). Window size classes, grids, list/detail panes, foldable hinge splits and
// right-to-left rules as functions. No UI, no native module, no clock, no network, no storage, no runtime dependencies. The window and fold come in through ports.
export const ADAPTIVE_LAYOUT_VERSION = "0.1.0";
export * from "./breakpoints";
export * from "./window";
export * from "./grid";
export * from "./rtl";
export * from "./fold";
export * from "./layout";
export * from "./i18n";
export * from "./flag";
