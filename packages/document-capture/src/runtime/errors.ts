import { CaptureError, type CaptureErrorCode } from "../errors";

/** Error shape that crosses the SDK boundary (UI, metrics, upload results). No message text, no content, no path, no file name. */
export interface StructuredError {
  readonly code: CaptureErrorCode;
  readonly retryable: boolean;
  readonly messageKey: string;
  /** Short token of the step that failed, for diagnostics. Never free text. */
  readonly phase?: string;
}

/**
 * Normalises anything thrown into a CaptureError. The original message is deliberately never read or copied: platform errors can contain
 * file paths or names. An AbortError means the person cancelled.
 */
export function toCaptureError(e: unknown): CaptureError {
  if (e instanceof CaptureError) return e;
  if (typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError") return new CaptureError("CANCELLED_BY_USER");
  return new CaptureError("INTERNAL");
}

export function toStructured(e: unknown, phase?: string, retryableOverride?: boolean): StructuredError {
  const c = toCaptureError(e);
  const out: StructuredError = { code: c.code, retryable: retryableOverride ?? c.retryable, messageKey: c.messageKey };
  return phase && /^[A-Za-z0-9_.-]{1,40}$/.test(phase) ? { ...out, phase } : out;
}

/** Errors for which another entry path (raw camera, file import) is a sensible next step. Permission errors are not in this set: the person decides. */
const FALLBACKABLE: ReadonlySet<CaptureErrorCode> = new Set(["SCANNER_UNAVAILABLE", "SCANNER_COMPONENT_DOWNLOAD_REQUIRED", "DEVICE_UNSUPPORTED"]);
export const isFallbackable = (c: CaptureErrorCode): boolean => FALLBACKABLE.has(c);
