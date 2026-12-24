/** Machine codes only. Error messages never contain a scanned or encoded payload (scan payloads are never logged). */
export type BarcodeErrorCode = "DISABLED" | "UNAVAILABLE" | "PERMISSION_DENIED" | "ALREADY_ACTIVE" | "NOT_ACTIVE" | "PAYLOAD_TOO_LONG" | "INVALID_OPTION" | "INVALID_PAYLOAD" | "PORT_FAILED";

export class BarcodeError extends Error {
  readonly code: BarcodeErrorCode;
  constructor(code: BarcodeErrorCode) {
    super(`barcode: ${code}`);
    this.name = "BarcodeError";
    this.code = code;
  }
}
