import { CHALLENGE_ID_RE, isShareId } from "./ids";
import { SHARE_POLICY } from "./policy";
import { createSecret, normalizeCode, type SecretValue } from "./secret";
import { parseGrantResponse, parsePreview } from "./validate";
import type { ShareMessageKey } from "./errors";
import type { SharePreview, ShareTransport } from "./types";

type Msg = { readonly messageKey: ShareMessageKey };
export type RecipientState =
  | ({ readonly step: "idle" } & Msg)
  | ({ readonly step: "loading" } & Msg)
  | ({ readonly step: "unavailable" } & Msg)
  | ({ readonly step: "disabled" } & Msg)
  | ({ readonly step: "error" } & Msg)
  | ({ readonly step: "rate_limited"; readonly retryAfterSeconds: number } & Msg)
  | ({ readonly step: "needs_code"; readonly preview: Extract<SharePreview, { state: "available" }>; readonly attemptsLeft: number } & Msg)
  | ({ readonly step: "checking_code" } & Msg)
  | ({ readonly step: "needs_verification"; readonly attemptsLeft: number } & Msg)
  | ({ readonly step: "checking_proof" } & Msg)
  | ({ readonly step: "granted"; readonly expiresAt: number } & Msg);

export interface RecipientConfig {
  readonly transport: ShareTransport;
  /** Kill switch `kuxf.secure_sharing`. */
  readonly isEnabled: () => boolean;
  readonly now?: () => number;
}

/**
 * The recipient side as a small state machine. The link only supplies the share handle. Nothing is persisted: the share handle, code, challenge id and grant live in memory
 * and are dropped by `leave()`. The grant is a `SecretValue` (a header value for the owning product's requests, never part of a URL).
 */
export function createRecipientFlow(cfg: RecipientConfig) {
  const now = cfg.now ?? Date.now;
  let shareId: string | null = null;
  let challengeId: string | null = null;
  let preview: Extract<SharePreview, { state: "available" }> | null = null;
  let grant: SecretValue | null = null;
  let grantExpiresAt = 0;
  let codeAttempts = 0;
  let proofAttempts = 0;
  let state: RecipientState = { step: "idle", messageKey: "share.code_prompt" };

  const drop = (): void => { grant?.clear(); grant = null; challengeId = null; preview = null; };
  const set = (s: RecipientState): RecipientState => { state = s; return s; };
  const off = (): RecipientState => { drop(); return set({ step: "disabled", messageKey: "share.disabled" }); };
  const needsCode = (key: ShareMessageKey): RecipientState => (preview ? set({ step: "needs_code", preview, attemptsLeft: SHARE_POLICY.maxFailedCodeAttempts - codeAttempts, messageKey: key }) : set({ step: "unavailable", messageKey: "share.unavailable" }));
  const applyGrant = (g: string, expiresAt: number): RecipientState => { grant?.clear(); grant = createSecret(g, { once: false }); grantExpiresAt = expiresAt; challengeId = null; return set({ step: "granted", expiresAt, messageKey: "share.granted" }); };

  return {
    state: (): RecipientState => state,
    /** Called with the handle the link resolver produced. Loads the PHI-free preview. */
    async open(id: string): Promise<RecipientState> {
      drop(); codeAttempts = 0; proofAttempts = 0; shareId = null;
      if (!cfg.isEnabled()) return off();
      if (!isShareId(id)) return set({ step: "unavailable", messageKey: "share.unavailable" });
      shareId = id;
      set({ step: "loading", messageKey: "share.code_prompt" });
      try {
        const p = parsePreview(await cfg.transport.preview(id));
        if (p.state === "unavailable") return set({ step: "unavailable", messageKey: "share.unavailable" });
        if (p.state === "rate_limited") return set({ step: "rate_limited", retryAfterSeconds: p.retryAfterSeconds, messageKey: "share.rate_limited" });
        preview = p;
        return needsCode("share.code_prompt");
      } catch { return set({ step: "error", messageKey: "share.error_generic" }); }
    },
    /** The access code the person typed. A malformed code never leaves the device and does not use an attempt. */
    async submitCode(input: string): Promise<RecipientState> {
      if (!cfg.isEnabled()) return off();
      if (state.step !== "needs_code" || shareId === null) return state;
      const code = normalizeCode(input);
      if (code === null) return needsCode("share.code_wrong");
      set({ step: "checking_code", messageKey: "share.code_prompt" });
      try {
        const { result, grant: g } = parseGrantResponse(await cfg.transport.redeem(shareId, code), true);
        switch (result.status) {
          case "granted": return applyGrant(g as string, result.expiresAt);
          case "verification_required": challengeId = result.challengeId; return set({ step: "needs_verification", attemptsLeft: SHARE_POLICY.maxFailedCodeAttempts - proofAttempts, messageKey: "share.verification_required" });
          case "rate_limited": return set({ step: "rate_limited", retryAfterSeconds: result.retryAfterSeconds, messageKey: "share.rate_limited" });
          case "disabled": return off();
          default:
            codeAttempts += 1;
            if (codeAttempts >= SHARE_POLICY.maxFailedCodeAttempts) { drop(); return set({ step: "unavailable", messageKey: "share.unavailable" }); }
            return needsCode("share.code_wrong");
        }
      } catch { return needsCode("share.error_generic"); }
    },
    /** The recipient verification proof (for example the one-time code sent to the contact on file). Only after the right access code. */
    async submitProof(proof: string): Promise<RecipientState> {
      if (!cfg.isEnabled()) return off();
      if (state.step !== "needs_verification" || challengeId === null || !CHALLENGE_ID_RE.test(challengeId)) return state;
      if (typeof proof !== "string" || proof.length === 0 || proof.length > 256) return set({ step: "needs_verification", attemptsLeft: SHARE_POLICY.maxFailedCodeAttempts - proofAttempts, messageKey: "share.verification_failed" });
      const cid = challengeId;
      set({ step: "checking_proof", messageKey: "share.verification_required" });
      try {
        const { result, grant: g } = parseGrantResponse(await cfg.transport.verify(cid, proof), false);
        switch (result.status) {
          case "granted": return applyGrant(g as string, result.expiresAt);
          case "rate_limited": return set({ step: "rate_limited", retryAfterSeconds: result.retryAfterSeconds, messageKey: "share.rate_limited" });
          case "disabled": return off();
          default:
            proofAttempts += 1;
            if (proofAttempts >= SHARE_POLICY.maxFailedCodeAttempts) { drop(); return set({ step: "unavailable", messageKey: "share.unavailable" }); }
            return set({ step: "needs_verification", attemptsLeft: SHARE_POLICY.maxFailedCodeAttempts - proofAttempts, messageKey: "share.verification_failed" });
        }
      } catch { return set({ step: "needs_verification", attemptsLeft: SHARE_POLICY.maxFailedCodeAttempts - proofAttempts, messageKey: "share.error_generic" }); }
    },
    /** The bearer grant for requests to the owning product (header only). Null when not granted, expired, left or the kill switch is off. */
    grant(): SecretValue | null {
      if (!cfg.isEnabled() || grant === null || now() >= grantExpiresAt) { if (grant !== null) { drop(); } return null; }
      return grant;
    },
    /** Leaving the screen, signing out or backgrounding: forget everything. */
    leave(): RecipientState { drop(); shareId = null; codeAttempts = 0; proofAttempts = 0; return set({ step: "idle", messageKey: "share.code_prompt" }); },
  };
}
export type RecipientFlow = ReturnType<typeof createRecipientFlow>;
