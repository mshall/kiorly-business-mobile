# `@kiorly/wallet` 0.3.0 (supersedes 0.2.1; adds country route policy, see CHANGELOG 0.3.0 and 0.2.1 revoke rule)

Pure TypeScript client helpers for KUXF wallet passes (CAP-17, unit WN-04). Zero runtime dependencies, no native module import, no signing, no keys or certificates. Server-side issuance and signing live in the platform issuance module; native wallet SDK calls live in separate native adapter packages.

## What is in 0.2.0
- **Nine closed templates** (`WALLET_TEMPLATE_IDS`): `patient_identity_ref`, `passport_ref`, `appointment`, `membership`, `loyalty`, `provider_identification`, `facility_access`, `event_service`, `queue_ticket`. A `PassDraft` carries ONLY `kind`, `opaqueRef` (opaque handle; `kq2_` prefix for `passport_ref`), optional `startsAt` (required for `appointment` and `event_service` only) and `expiresAt`. Unknown fields, names, clinic or doctor text, locations, amounts and free text are refused. Never-eligible kinds (receipts, payments, documents, insurance, money, clinical) are refused.
- **Lifetime caps** (`MAX_PASS_LIFETIME_MS`): `queue_ticket` 1 day, `appointment` and `event_service` 90 days, `facility_access` 7 days, other six templates 366 days (`passport_ref` capped at 366 days proposal while Passport card lifetime alignment and 60 s server revocation stay server-side).
- **Capability matrix lookup** (`lookupWalletCapability`, `createDefaultCapabilityMatrix`): lookup by platform, template id and region (ISO-3166-1 alpha-2 style code such as `EG`, `SA`, `AE`). Default for web, unknown platform or unknown template is `UNSUPPORTED`. Initial cells are `PLANNED` (iOS, Android) or `UNVERIFIED` (Huawei, HarmonyOS; mobile regions `UNVERIFIED`) — never verified or enabled, and `operations` is empty because nothing is verified. `shouldShowWalletEntry(flag, cell)` hides an entry point when `kuxf.wallet` is OFF or the cell is `UNSUPPORTED`.
- **Revoke and update request builders and status mapping**: `buildRevokeRequest` and `buildUpdateRequest` are pure builders returning static-path POST request specs (`/wallet/passes/revoke`, `/wallet/passes/update`) with opaque refs in the body (never in URL paths). `mapPassStatus` maps all 11 lifecycle states to honest UI status and string keys: `INSTALL_REPORTED` and `DISTRIBUTED` have `installedConfirmed: false` and never report `active` — a client report is a claim, not proof. `mapOperationResponse` maps server/adapter responses to clean codes with `fallback: "in_app_code"` and never copies provider error text.
- **Contracts vocabulary parity**: `WALLET_PASS_STATES`, `WALLET_TEMPLATE_IDS`, `WALLET_ERROR_CODES`, `WALLET_NEVER_ELIGIBLE`, `WALLET_PASS_TRANSITIONS`, `canWalletTransition` and `isWalletTerminalState` are verified in `vocabulary-parity.test.ts` against the byte-exact upstream contracts `src/wallet-issuance.ts` file (git blob SHA-1 pinned and checked) so local copies cannot drift, while `src/` keeps zero runtime dependencies.
- **Strings and review status**: `WALLET_MESSAGES` covers all four locales (`ar`, `en`, `fr`, `es`). All 22 strings added in 0.2.0 are `MACHINE_DRAFT` in all four locales via `walletStringReviewStatus` and `WALLET_KEY_REVIEW_STATUS`; locale-level `WALLET_STRING_REVIEW_STATUS` from 0.1.0 is unchanged for compatibility. Lock-screen titles come only from `pass.title.<templateId>` keys, never from pass data.

## Kill switch and fallback
`kuxf.wallet` (already in contracts catalogue; default ON, only strict `false` disables). When OFF: `addPass` returns `disabled` with `in_app_code` fallback; request builders return `UNSUPPORTED` with `in_app_code` fallback; `shouldShowWalletEntry` returns `false`.

## Support and evidence boundary
All templates and matrix cells here are **FIXTURE_TESTED** pure logic only. No physical wallet, native adapter, issuer account or signing key is configured. Device and provider behaviour on iOS, Android and Huawei remains **UNVERIFIED** until human physical-device matrix rows exist. `private: true` — consumed by vendoring `vendor/kiorly-wallet-0.2.0.tgz` and checking its `.sha256`.

## 0.2.1 correction
When `kuxf.wallet` is OFF, revocation request building (`buildRevokeRequest`) still succeeds for valid input so consent withdrawal or staff revocation is never blocked. Issuance (`addPass`) and updates (`buildUpdateRequest`) stay blocked with `in_app_code` fallback. Packaged as `vendor/kiorly-wallet-0.2.1.tgz` (0.1.0 and 0.2.0 tarballs remain in `vendor/`).

## Country route policy (`0.3.0`)

`resolveCountryWalletRoute` combines platform integrity (`providerFor`: `ios` -> `apple_wallet`, `android` -> `google_wallet`, `huawei` -> `huawei_wallet`, `web`/`unknown` unsupported), template check, master `kuxf.wallet` and per-provider flags (`WALLET_PROVIDER_FLAG_KEYS`), capability matrix lookup and an injectable `CountryWalletPolicy` over the caller's replaceable `adapters` registry (`WalletPorts` by provider). Default policy lists `EG`, `SA`, `AE` as `UNVERIFIED`; unknown countries and non-verified regions return `canAttemptNative: false` with `fallback: "in_app_code"`. Marking a country `VERIFIED` in policy requires an `evidenceRef` code — route readiness is never `DEVICE_VERIFIED` support and never replaces `addPass` policy/probe checks.

## Rollback / status

Server-side adapter selection (`WalletIssuanceService`) is already replaceable and country-gated through `describe().regions` (empty until verified), so this helper is for the pure client route layer only. Fixture-tested only; no issuer account or certificate is configured and all passes keep `in_app_code` fallback.
