import { validatePassDraft } from "./policy";
import { isWalletEnabled } from "./flag";
import type { WalletMessageKey } from "./messages";
import { WALLET_ERROR_CODES } from "./vocabulary";
import type { Fallback } from "./types";
import type { WalletErrorCode, WalletPassState } from "./vocabulary";

export const WALLET_REVOKE_REASONS = ["CONSENT_WITHDRAWN", "IDENTITY_DISPUTE", "REFUND", "UNLINK", "STAFF_ACTION"] as const;
export type WalletRevokeReason = (typeof WALLET_REVOKE_REASONS)[number];

export interface WalletRequestSpec {
  readonly method: "POST";
  readonly path: string;
  readonly body: Readonly<Record<string, unknown>>;
}

export type BuildRequestResult =
  | { readonly ok: true; readonly request: WalletRequestSpec }
  | { readonly ok: false; readonly code: WalletErrorCode; readonly fallback: Fallback };

export type PassUiStatus = "preparing" | "awaiting_install" | "install_reported" | "active" | "updating" | "expired" | "revoked" | "replaced" | "failed" | "unknown";

export interface PassStatusView {
  readonly status: PassUiStatus;
  readonly messageKey: WalletMessageKey;
  readonly installedConfirmed: boolean;
  readonly fallback: Fallback;
}

export interface OperationResponseView {
  readonly status: "ok" | "unsupported" | "rate_limited" | "failed" | "invalid";
  readonly code?: WalletErrorCode;
  readonly messageKey: WalletMessageKey;
  readonly fallback: Fallback;
}

const FALLBACK: Fallback = "in_app_code";
const REQ_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const BASE_PATH_RE = /^\/[A-Za-z0-9/_-]{0,120}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const invalid = (): BuildRequestResult => ({ ok: false, code: "INVALID", fallback: FALLBACK });
const disabled = (): BuildRequestResult => ({ ok: false, code: "UNSUPPORTED", fallback: FALLBACK });

const basePathOf = (opts?: { basePath?: string }): string | null => {
  const b = opts?.basePath ?? "/wallet/passes";
  return BASE_PATH_RE.test(b) ? b.replace(/\/+$/, "") || "/wallet/passes" : null;
};

const validPassRef = (ref: unknown): ref is string =>
  typeof ref === "string" && ref.length >= 12 && ref.length <= 64 && /^[A-Za-z0-9_-]+$/.test(ref) && !/^[0-9]+$/.test(ref);

export function buildRevokeRequest(
  input: unknown,
  options?: { readonly isEnabled?: boolean | null; readonly basePath?: string },
): BuildRequestResult {
  // Revocation never stops on kill switch OFF (server issuance core rule: kuxf.wallet stops issuance and updates only).
  const base = basePathOf(options);
  if (!base || !isRecord(input)) return invalid();
  for (const k of Object.keys(input)) if (k !== "passRef" && k !== "reasonCode" && k !== "requestId") return invalid();
  const { passRef, reasonCode, requestId } = input;
  if (!validPassRef(passRef) || typeof reasonCode !== "string" || !(WALLET_REVOKE_REASONS as readonly string[]).includes(reasonCode)) return invalid();
  if (typeof requestId !== "string" || !REQ_ID_RE.test(requestId)) return invalid();
  return {
    ok: true,
    request: Object.freeze({
      method: "POST",
      path: `${base}/revoke`,
      body: Object.freeze({ passRef, reasonCode, requestId }),
    }),
  };
}

export function buildUpdateRequest(
  input: unknown,
  nowMs: number,
  options?: { readonly isEnabled?: boolean | null; readonly basePath?: string },
): BuildRequestResult {
  if (!isWalletEnabled(options?.isEnabled)) return disabled();
  const base = basePathOf(options);
  if (!base || !isRecord(input)) return invalid();
  const allowed = new Set(["passRef", "templateId", "expiresAt", "startsAt", "requestId", "expectedRevision"]);
  for (const k of Object.keys(input)) if (!allowed.has(k)) return invalid();
  const { passRef, templateId, expiresAt, startsAt, requestId, expectedRevision } = input;
  if (!validPassRef(passRef) || typeof templateId !== "string" || typeof requestId !== "string" || !REQ_ID_RE.test(requestId)) return invalid();
  if (expectedRevision !== undefined && !(Number.isSafeInteger(expectedRevision) && (expectedRevision as number) >= 1)) return invalid();
  const draftInput: Record<string, unknown> = { kind: templateId, opaqueRef: passRef, expiresAt };
  if (startsAt !== undefined) draftInput.startsAt = startsAt;
  const checked = validatePassDraft(draftInput, nowMs);
  if (!checked.ok) return invalid();
  const body: Record<string, unknown> = { passRef, templateId, expiresAt, requestId };
  if (startsAt !== undefined) body.startsAt = startsAt;
  if (expectedRevision !== undefined) body.expectedRevision = expectedRevision;
  return { ok: true, request: Object.freeze({ method: "POST", path: `${base}/update`, body: Object.freeze(body) }) };
}

export function mapPassStatus(state: WalletPassState | string): PassStatusView {
  switch (state) {
    case "DRAFTED":
    case "AUTHORIZED":
    case "SIGNED":
      return { status: "preparing", messageKey: "wallet.preparing", installedConfirmed: false, fallback: FALLBACK };
    case "DISTRIBUTED":
      return { status: "awaiting_install", messageKey: "wallet.awaiting_install", installedConfirmed: false, fallback: FALLBACK };
    case "INSTALL_REPORTED":
      return { status: "install_reported", messageKey: "wallet.install_reported", installedConfirmed: false, fallback: FALLBACK };
    case "ACTIVE":
      return { status: "active", messageKey: "wallet.active", installedConfirmed: true, fallback: FALLBACK };
    case "UPDATED":
      return { status: "updating", messageKey: "wallet.updating", installedConfirmed: true, fallback: FALLBACK };
    case "EXPIRED":
      return { status: "expired", messageKey: "wallet.expired", installedConfirmed: false, fallback: FALLBACK };
    case "REVOKED":
      return { status: "revoked", messageKey: "wallet.revoked", installedConfirmed: false, fallback: FALLBACK };
    case "REPLACED":
      return { status: "replaced", messageKey: "wallet.replaced", installedConfirmed: false, fallback: FALLBACK };
    case "FAILED":
      return { status: "failed", messageKey: "wallet.failed", installedConfirmed: false, fallback: FALLBACK };
    default:
      return { status: "unknown", messageKey: "wallet.status_unknown", installedConfirmed: false, fallback: FALLBACK };
  }
}

export function mapOperationResponse(response: unknown, operation: "revoke" | "update" = "revoke"): OperationResponseView {
  if (isRecord(response) && response.ok === true) {
    return { status: "ok", messageKey: operation === "update" ? "wallet.update_requested" : "wallet.revoke_requested", fallback: FALLBACK };
  }
  const code = isRecord(response) && typeof response.code === "string" ? response.code : undefined;
  const httpStatus = isRecord(response) && typeof response.httpStatus === "number" ? response.httpStatus : undefined;
  const failedMsg: WalletMessageKey = operation === "update" ? "wallet.update_failed" : "wallet.revoke_failed";

  if (code === "UNSUPPORTED" || (isRecord(response) && response.status === "unsupported")) {
    return { status: "unsupported", code: "UNSUPPORTED", messageKey: operation === "update" ? "wallet.update_unsupported" : "wallet.unsupported", fallback: FALLBACK };
  }
  if (code === "RATE_LIMITED" || httpStatus === 429) {
    return { status: "rate_limited", code: "RATE_LIMITED", messageKey: failedMsg, fallback: FALLBACK };
  }
  if (code === "INVALID") {
    return { status: "invalid", code: "INVALID", messageKey: "wallet.invalid", fallback: FALLBACK };
  }
  const safeCode: WalletErrorCode = code && (WALLET_ERROR_CODES as readonly string[]).includes(code) ? (code as WalletErrorCode) : "TRANSIENT";
  return { status: "failed", code: safeCode === "INVALID" ? "TRANSIENT" : safeCode, messageKey: failedMsg, fallback: FALLBACK };
}
