/**
 * @kiorly/secure-sharing: secure sharing client core (CAP-09) for the Kiorly staff and patient apps. Pure TypeScript, zero runtime dependencies, no React Native or DOM import.
 * A share has an opaque handle (the only thing in a link, built through the `@kiorly/deep-links` builder port) and a separate access code shown once. The link alone never opens
 * anything; clinical content also needs recipient verification. Expiry is short and bounded, revoke is one-way and immediate (server side), the preview is a closed PHI-free shape.
 * The server half is `@kiorly/platform/share-token` in kiorly-backend-components. The network is a port.
 */
export * from "./types";
export { SECURE_SHARING_FLAG, SDK_VERSION, SHARE_CONTRACT_VERSION } from "./flag";
export { SHARE_POLICY, scopePolicy } from "./policy";
export { SHARE_ID_RE, CHALLENGE_ID_RE, OPAQUE_ID_RE, isShareId, isOpaqueId } from "./ids";
export { ShareError, isShareError } from "./errors";
export type { ShareErrorCode, ShareMessageKey } from "./errors";
export { createSecret, normalizeCode, formatCode } from "./secret";
export type { SecretValue } from "./secret";
export { SHARE_ROUTE, SHARE_LINK_KIND, SHARE_LINK_HEAD, MAX_SHARE_LINK_LENGTH, buildShareLink, buildSharePayload } from "./link";
export { parsePreview, parseGrantResponse, parseMint, parseRevoke } from "./validate";
export { createShareSender, validateMintRequest } from "./sender";
export type { CreatedShare, SenderConfig, ShareSender } from "./sender";
export { createRecipientFlow } from "./recipient";
export type { RecipientConfig, RecipientFlow, RecipientState } from "./recipient";
export { SHARE_LOCALES, SHARE_MESSAGES, SHARE_MESSAGE_KEYS, createMessages } from "./messages";
