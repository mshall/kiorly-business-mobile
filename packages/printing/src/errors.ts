/** Closed set of print failure codes. Messages are fixed text per code: they never contain document data, names, paths or printer addresses. */
export const PRINT_ERROR_CODES = [
  "INVALID_DATA", "UNKNOWN_TEMPLATE", "UNSUPPORTED_PAPER", "UNSUPPORTED_DOCUMENT", "FONT_MISSING", "QR_PORT_MISSING", "RENDER_FAILED",
  "PRINTER_OFFLINE", "PAPER_OUT", "TIMEOUT", "REJECTED", "UNKNOWN", "FEATURE_DISABLED", "MAX_ATTEMPTS", "NOT_FOUND", "INVALID_STATE",
] as const;
export type PrintErrorCode = (typeof PRINT_ERROR_CODES)[number];

const MESSAGES: Record<PrintErrorCode, string> = {
  INVALID_DATA: "document data failed validation",
  UNKNOWN_TEMPLATE: "template is not registered",
  UNSUPPORTED_PAPER: "paper or label size is not supported by this template",
  UNSUPPORTED_DOCUMENT: "the printer cannot print this document kind",
  FONT_MISSING: "the Arabic font is not available",
  QR_PORT_MISSING: "no QR encoder was supplied",
  RENDER_FAILED: "rendering failed",
  PRINTER_OFFLINE: "printer is offline or unreachable",
  PAPER_OUT: "printer is out of paper or the cover is open",
  TIMEOUT: "printer did not answer in time",
  REJECTED: "printer rejected the job",
  UNKNOWN: "unknown print failure",
  FEATURE_DISABLED: "printing is switched off (kuxf.printing)",
  MAX_ATTEMPTS: "maximum print attempts reached",
  NOT_FOUND: "print job not found",
  INVALID_STATE: "operation not allowed in the current job state",
};

/** Codes after which paper may already have been printed (the acknowledgement may simply have been lost). A retry is then marked as a possible duplicate. */
export const AMBIGUOUS_OUTCOME_CODES: ReadonlySet<PrintErrorCode> = new Set<PrintErrorCode>(["TIMEOUT", "UNKNOWN"]);

const DEFAULT_RETRYABLE: Record<PrintErrorCode, boolean> = {
  INVALID_DATA: false, UNKNOWN_TEMPLATE: false, UNSUPPORTED_PAPER: false, UNSUPPORTED_DOCUMENT: false, FONT_MISSING: false, QR_PORT_MISSING: false, RENDER_FAILED: false,
  PRINTER_OFFLINE: true, PAPER_OUT: true, TIMEOUT: true, REJECTED: false, UNKNOWN: true, FEATURE_DISABLED: false, MAX_ATTEMPTS: false, NOT_FOUND: false, INVALID_STATE: false,
};

export class PrintError extends Error {
  readonly code: PrintErrorCode;
  readonly retryable: boolean;
  constructor(code: PrintErrorCode, retryable: boolean = DEFAULT_RETRYABLE[code]) {
    super(MESSAGES[code]);
    this.name = "PrintError";
    this.code = code;
    this.retryable = retryable;
  }
}

export function isPrintError(e: unknown): e is PrintError {
  return e instanceof PrintError || (typeof e === "object" && e !== null && (e as { name?: unknown }).name === "PrintError" && typeof (e as { code?: unknown }).code === "string");
}

/** Reduce any thrown value to a code and a retry flag. The original message is dropped on purpose: printer drivers put addresses and document text in it. */
export function classifyError(e: unknown): { code: PrintErrorCode; retryable: boolean } {
  if (isPrintError(e) && (PRINT_ERROR_CODES as readonly string[]).includes(e.code)) return { code: e.code, retryable: e.retryable === true };
  return { code: "UNKNOWN", retryable: true };
}
