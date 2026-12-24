/** Structured errors. `messageKey` is an i18n key (ar/en/fr/es); no error carries document content, file names or personal data. */
export const CAPTURE_ERROR_CODES = [
  "TRANSFORMATION_FORBIDDEN", // clinical-integrity hard error: a non-document mode asked for a transformation
  "SCANNER_NOT_ALLOWED_FOR_MODE",
  "RAW_CAMERA_NOT_ALLOWED_FOR_MODE",
  "IMPORT_NOT_ALLOWED_FOR_MODE",
  "CAPTURE_DELEGATED_TO_OWNER",
  "PERMISSION_DENIED",
  "PERMISSION_BLOCKED",
  "SCANNER_UNAVAILABLE",
  "SCANNER_COMPONENT_DOWNLOAD_REQUIRED",
  "DEVICE_UNSUPPORTED",
  "ADAPTER_NOT_FOUND",
  "ADAPTER_VENDOR_NOT_ALLOWED_IN_BUILD",
  "CANCELLED_BY_USER",
  "PAGE_LIMIT_EXCEEDED",
  "FILE_TOO_LARGE",
  "MIME_NOT_ALLOWED",
  "QUALITY_UNACCEPTABLE",
  "STORAGE_FULL",
  "TEMP_FILE_MISSING",
  "PDF_ASSEMBLY_FAILED",
  "INTERNAL",
] as const;
export type CaptureErrorCode = (typeof CAPTURE_ERROR_CODES)[number];

const RETRYABLE: ReadonlySet<CaptureErrorCode> = new Set(["PERMISSION_DENIED", "SCANNER_COMPONENT_DOWNLOAD_REQUIRED", "STORAGE_FULL", "TEMP_FILE_MISSING", "PDF_ASSEMBLY_FAILED", "QUALITY_UNACCEPTABLE"]);

export class CaptureError extends Error {
  readonly code: CaptureErrorCode;
  readonly retryable: boolean;
  readonly messageKey: string;
  constructor(code: CaptureErrorCode) {
    super(code); // the message is the code only: never document content
    this.name = "CaptureError";
    this.code = code;
    this.retryable = RETRYABLE.has(code);
    this.messageKey = `documentCapture.error.${code}`;
  }
}
