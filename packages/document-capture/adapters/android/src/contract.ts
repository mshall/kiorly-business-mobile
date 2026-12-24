/**
 * The ONE seam to the platform-neutral contract (DC-01 files, read-only here). Every other file of this adapter imports the contract from here,
 * so a future change of how the contract package is consumed (relative source today, vendored tarball later) touches this file only.
 */
export {
  CaptureError, SDK_VERSION, MODE_POLICIES, assertEntryAllowed, assertOperationAllowed, combineQuality, CAPTURE_LOCALES,
} from "../../../src";
export type {
  AdapterEntry, AdapterManifest, CaptureAdapter, CaptureCapabilities, CaptureErrorCode, CaptureLocale, CaptureMode, CaptureOutcome, CapturedPage,
  CaptureRequest, PageMime, ProcessingMetadata, ScannerAvailability, TempFileRef, TransformOperation, TransformRecord, AdapterRegistry,
} from "../../../src";
