/**
 * @kiorly/nfc: NFC tag reading (CAP-19) for the Kiorly staff and patient apps. Pure TypeScript, zero runtime dependencies, no native module, no React Native or DOM import.
 * Read only (no write, no card emulation, no tag UID). The native reader is an injected port. A Kiorly tag carries one opaque handle and nothing else; every other record is ignored.
 * Clinical identity tags are resolved only through the shared identity port, and the handle never leaves this package in that case. Where the platform, a port or an entitlement is
 * missing the result is `unsupported` with a manual entry fallback; support is never faked. Tag payloads are never logged or sent.
 */
export { NFC_FLAG_KEY, NFC_VERSION, isNfcEnabled } from "./flag";
export * from "./types";
export { parseRecords, NFC_MIME_TYPE, MAX_RECORDS, MAX_PAYLOAD_BYTES } from "./parse";
export type { ParseCode, ParseResult } from "./parse";
export { TagHandle, isTagHandle } from "./handle";
export { probeNfc } from "./provider";
export type { NfcProbe } from "./provider";
export { createNfcReader, DEFAULT_TIMEOUT_MS, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS } from "./reader";
export type { NfcReader, NfcResult, ReadOptions } from "./reader";
export { NFC_LOCALES, NFC_MESSAGES, NFC_MESSAGE_KEYS, NFC_STRING_REVIEW_STATUS, nfcString, messageForResult } from "./messages";
export type { NfcMessageKey } from "./messages";
