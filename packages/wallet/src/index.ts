/**
 * @kiorly/wallet: wallet pass handling (CAP-17) for the Kiorly staff and patient apps. Pure TypeScript, zero runtime dependencies, no native module, no React Native or DOM import.
 * Native wallets are injected ports. A pass carries only an opaque handle and times (closed shape, no name, no health detail). Signing is a server-side issuer port; this package holds no key.
 * Where the platform, the issuer or the native port is missing the result is `unsupported` with an in-app code fallback; support is never faked.
 */
export { WALLET_FLAG_KEY, WALLET_VERSION, isWalletEnabled } from "./flag";
export * from "./types";
export { validatePassDraft, MAX_PASS_LIFETIME_MS, PASS_KINDS } from "./policy";
export type { PolicyCode, PolicyResult } from "./policy";
export { providerFor, probeWallet } from "./provider";
export type { WalletAvailability } from "./provider";
export { addPass } from "./flow";
export type { WalletResult } from "./flow";
export { WALLET_LOCALES, WALLET_MESSAGES, WALLET_MESSAGE_KEYS, WALLET_STRING_REVIEW_STATUS, walletString, passTitle, messageForResult } from "./messages";
export type { WalletMessageKey } from "./messages";
export {
  WALLET_PASS_STATES, WALLET_TEMPLATE_IDS, WALLET_ERROR_CODES, WALLET_NEVER_ELIGIBLE, WALLET_PASS_TRANSITIONS,
  canWalletTransition, isWalletTerminalState,
} from "./vocabulary";
export type { WalletPassState, WalletTemplateId, WalletErrorCode } from "./vocabulary";
export { lookupWalletCapability, createDefaultCapabilityMatrix, shouldShowWalletEntry } from "./capability-matrix";
export type { CapabilityCellStatus, CapabilityOperation, WalletCapabilityCell } from "./capability-matrix";
export {
  WALLET_REVOKE_REASONS, buildRevokeRequest, buildUpdateRequest, mapPassStatus, mapOperationResponse,
} from "./lifecycle";
export type { WalletRevokeReason, WalletRequestSpec, BuildRequestResult, PassUiStatus, PassStatusView, OperationResponseView } from "./lifecycle";
export { WALLET_KEY_REVIEW_STATUS, walletStringReviewStatus } from "./messages";
export {
  WALLET_PROVIDER_FLAG_KEYS, DEFAULT_COUNTRY_WALLET_POLICY, createCountryWalletPolicy, resolveCountryWalletRoute, selectCountryWalletPorts,
} from "./country-routing";
export type {
  CountryRegionStatus, CountryWalletPolicyEntry, CountryWalletPolicy, CountryRouteReason, CountryWalletRouteResult, ResolveCountryWalletRouteInput,
} from "./country-routing";
