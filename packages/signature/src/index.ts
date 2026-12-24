/** @kiorly/signature: consent receipts and signature stroke model (CAP-11, KUXF-12). Records an acknowledgement; makes no legal-equivalence claim. */
export const SIGNATURE_VERSION = "0.1.0";
export * from "./errors";
export * from "./canonical";
export { sha256Hex, sha256OfString, utf8 } from "./sha256";
export * from "./fields";
export * from "./strokes";
export * from "./receipt";
export * from "./ledger";
export * from "./consent-text";
export * from "./i18n";
export * from "./flags";
