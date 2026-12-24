/** Every failure carries a code and nothing else: no ids, no text, no coordinates ever reach an error message or a log. */
export const SIGNATURE_ERROR_CODES = [
  "CONTENT_INVALID", "CANONICALIZATION_UNAVAILABLE", "ID_INVALID", "FIELD_INVALID", "TIME_INVALID",
  "INK_REQUIRED", "INK_NOT_ALLOWED", "INK_INVALID", "RECEIPT_INVALID", "RECEIPT_HASH_MISMATCH",
  "REVOCATION_INVALID", "WITHDRAWAL_REQUIRES_ONLINE", "ALREADY_REVOKED", "CHAIN_BREAK", "DUPLICATE_ENTRY",
  "UNKNOWN_RECEIPT", "CONSENT_TEXT_MISSING", "CONSENT_TEXT_NOT_APPROVED", "LOCALE_UNSUPPORTED", "STROKE_STATE",
] as const;
export type SignatureErrorCode = (typeof SIGNATURE_ERROR_CODES)[number];

export class SignatureError extends Error {
  readonly code: SignatureErrorCode;
  constructor(code: SignatureErrorCode) {
    super(code);
    this.name = "SignatureError";
    this.code = code;
  }
}
export const fail = (code: SignatureErrorCode): never => { throw new SignatureError(code); };
