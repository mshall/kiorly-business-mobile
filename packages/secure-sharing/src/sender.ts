import { ShareError } from "./errors";
import { isOpaqueId, isShareId } from "./ids";
import { buildShareLink, buildSharePayload } from "./link";
import { scopePolicy, SHARE_POLICY } from "./policy";
import { createSecret, formatCode, type SecretValue } from "./secret";
import { parseMint, parseRevoke } from "./validate";
import type { MintRequest, ShareLinkBuilder, ShareLinkOptions, ShareLocale, ShareTransport } from "./types";

const CATEGORIES = ["document", "report", "image", "other"];
const SCOPES = ["general", "clinical"];

export interface SenderConfig {
  readonly transport: ShareTransport;
  /** `resolver.build` of `@kiorly/deep-links` (the table includes `SHARE_ROUTE`). */
  readonly buildLink: ShareLinkBuilder;
  readonly linkOptions: ShareLinkOptions;
  /** Kill switch `kuxf.secure_sharing`. Creating is refused when it is off; revoking never is. */
  readonly isEnabled: () => boolean;
}

export interface CreatedShare {
  readonly shareId: string;
  /** Opaque handle link. Safe to put in the share sheet, a message or a QR code: it grants nothing alone. */
  readonly link: string;
  /** The access code, grouped for reading aloud. SHOWN ONCE: the first `reveal()` returns it, the next throws. Give it to the recipient through a different channel than the link. */
  readonly code: SecretValue;
  readonly expiresAt: number;
  readonly maxAccesses: number;
  readonly requiresRecipientVerification: boolean;
  /** Generic share-sheet content (fixed sentence plus the link). Never the code. */
  sharePayload(locale: ShareLocale): { readonly message: string; readonly url: string };
}

/** Refuses early what the server would refuse (the server stays authoritative). */
export function validateMintRequest(req: MintRequest): void {
  if (!req || typeof req !== "object") throw new ShareError("SHARE_INVALID_REQUEST");
  if (!SCOPES.includes(req.scope) || !CATEGORIES.includes(req.category) || !isOpaqueId(req.productKey) || !isOpaqueId(req.resourceRef)) throw new ShareError("SHARE_INVALID_REQUEST");
  if (req.recipientRef !== undefined && !isOpaqueId(req.recipientRef)) throw new ShareError("SHARE_INVALID_REQUEST");
  if (req.scope === "clinical" && req.recipientRef === undefined) throw new ShareError("SHARE_RECIPIENT_REQUIRED");
  const p = scopePolicy(req.scope);
  if (req.ttlSeconds !== undefined && !(Number.isInteger(req.ttlSeconds) && req.ttlSeconds >= SHARE_POLICY.minTtlSeconds && req.ttlSeconds <= p.maxTtlSeconds)) throw new ShareError("SHARE_TTL_INVALID");
  if (req.maxAccesses !== undefined && !(Number.isInteger(req.maxAccesses) && req.maxAccesses >= 1 && req.maxAccesses <= p.maxAccesses)) throw new ShareError("SHARE_ACCESS_LIMIT_INVALID");
}

export function createShareSender(cfg: SenderConfig) {
  return {
    async create(req: MintRequest): Promise<CreatedShare> {
      if (!cfg.isEnabled()) throw new ShareError("SHARE_DISABLED");
      validateMintRequest(req);
      let raw: unknown;
      try { raw = await cfg.transport.mint(req); } catch { throw new ShareError("SHARE_TRANSPORT_FAILED"); }
      const m = parseMint(raw);
      if (req.scope === "clinical" && !m.requiresRecipientVerification) throw new ShareError("SHARE_BAD_RESPONSE");
      const p = scopePolicy(req.scope);
      if (m.maxAccesses > p.maxAccesses) throw new ShareError("SHARE_BAD_RESPONSE");
      const link = buildShareLink(cfg.buildLink, m.shareId, cfg.linkOptions);
      if (link.toUpperCase().includes(m.secret)) throw new ShareError("SHARE_LINK_INVALID");
      return Object.freeze({
        shareId: m.shareId, link, code: createSecret(formatCode(m.secret), { once: true }), expiresAt: m.expiresAt, maxAccesses: m.maxAccesses,
        requiresRecipientVerification: m.requiresRecipientVerification, sharePayload: (locale: ShareLocale) => buildSharePayload(link, locale),
      });
    },
    /** Always allowed, also with the kill switch off. One-way: the package has no way to bring a share back. */
    async revoke(shareId: string): Promise<true> {
      if (!isShareId(shareId)) throw new ShareError("SHARE_INVALID_REQUEST");
      let raw: unknown;
      try { raw = await cfg.transport.revoke(shareId); } catch { throw new ShareError("SHARE_TRANSPORT_FAILED"); }
      return parseRevoke(raw);
    },
  };
}
export type ShareSender = ReturnType<typeof createShareSender>;
