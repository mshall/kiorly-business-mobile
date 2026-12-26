# Changelog

## 0.3.0 (KUXF-WALLET-ACCOUNTS-1 / BOARD-V1 2b country route policy)

- Additive pure country-aware route policy (`country-routing.ts` exported from root barrel; exports map unchanged): `createCountryWalletPolicy` (default `EG`, `SA`, `AE` all `UNVERIFIED`, replaceable per-country entries, `VERIFIED` entries require a non-empty `evidenceRef` code), `resolveCountryWalletRoute` (platform integrity via `providerFor` — Huawei platform never falls back to Google/Apple; country/template/matrix/kill-switch/master + per-provider flags/adapter-registry checks) and `selectCountryWalletPorts` (returns ports only when `canAttemptNative` is true).
- Every non-ready result has `canAttemptNative: false` and `fallback: "in_app_code"` — until a country has an explicit evidence-backed `VERIFIED` policy entry, wallet add routes to the in-app code per the founder resolution. Route readiness never claims device support (`DEVICE_VERIFIED` still requires human physical-device matrix rows) and never bypasses `addPass` closed pass validation (`UNKNOWN_FIELD` refuses PHI).
- No new strings (all UI text continues to come from the existing `pass.title.*` and fallback strings, `MACHINE_DRAFT` review rules unchanged). Zero runtime dependencies, no `Date`/`console`/env/network reads. Packaged as `vendor/kiorly-wallet-0.3.0.tgz` (0.1.0, 0.2.0, 0.2.1 tarballs kept).

## 0.2.1 (revoke never blocked by kill switch)

- `buildRevokeRequest` now builds a valid revoke request even when `isEnabled` is `false`: kill switches (`kuxf.wallet` and per-provider flags) stop issuance and updates only and must never block revocation. `buildUpdateRequest` and `addPass` remain blocked on kill switch OFF with `in_app_code` fallback. Additive patch over 0.2.0 (same exports).

## 0.2.0 (WN-04)

- Added six templates alongside the existing `appointment`, `queue_ticket`, `membership`: `patient_identity_ref`, `passport_ref` (`kq2_` opaque ref), `loyalty`, `provider_identification`, `facility_access` (7 day cap), `event_service` (90 day cap; `startsAt` required like `appointment`); `queue_ticket` keeps 1 day cap and `appointment` 90 day cap. Closed payload keys unchanged (`kind`, `opaqueRef`, `startsAt`, `expiresAt`); unknown fields refused.
- Added capability matrix lookup by platform, template and region (`lookupWalletCapability`, `createDefaultCapabilityMatrix`) defaulting to `UNSUPPORTED` on unknown input; all initial cells are `PLANNED`, `UNVERIFIED` or `UNSUPPORTED` with no verified operations. `shouldShowWalletEntry` hides entry when kill switch OFF or cell `UNSUPPORTED`.
- Added pure revoke and update request builders (`buildRevokeRequest`, `buildUpdateRequest`), lifecycle status mapping (`mapPassStatus` — `INSTALL_REPORTED` never counts as confirmed installed) and operation response mapping (`mapOperationResponse`); explicit `in_app_code` fallback preserved. Kill switch `kuxf.wallet` OFF returns `UNSUPPORTED` without building requests.
- Lifecycle states, template ids, error codes and transition checks exported for parity with contracts `2.23.0` (`src/wallet-issuance.ts`); parity enforced by git-blob-pinned test fixture evaluated with Babel (zero runtime dependency).
- Added 22 strings in ar, en, fr, es, all flagged `MACHINE_DRAFT` in `WALLET_KEY_REVIEW_STATUS` / `walletStringReviewStatus` (human review founder-gated). Locale-level `WALLET_STRING_REVIEW_STATUS` kept unchanged for compatibility.
- Still pure TypeScript with zero runtime dependencies, no native import, no signing, no keys or certificates. `private: true` (not published to any registry); consumed via vendored tarball `vendor/kiorly-wallet-0.2.0.tgz`.

## 0.1.0

- Initial pure wallet package (`queue_ticket`, `appointment`, `membership`), closed opaque-ref draft validation, native `WalletPorts` and server `PassIssuer` port, `addPass` flow with explicit `in_app_code` fallback, kill switch `kuxf.wallet`, four-language strings.
