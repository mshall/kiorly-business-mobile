# Changelog

## 0.1.0

- Initial WN-05 slice: `createWalletIosPorts`, `createWalletAndroidPorts` and `createWalletCapabilityProbePorts` over injected native wallet bridges; strict never-success-without-native contract, clean error mapping and `in_app_code` compatibility through `@kiorly/wallet`; zero runtime dependencies; entries `.`, `./wallet-ios`, `./wallet-android`, `./package.json`.

## 0.2.0 (WN-06)

- Additive NFC read adapters `./nfc-ios` and `./nfc-android` plus `createNfcCapabilityProbePorts` using existing `nfc_reader` probe name; `createWalletIosPorts` and `createWalletAndroidPorts` unchanged.
- iOS defaults to `not_entitled` until `isEntitled: true` is explicitly supplied (founder entitlement action `KUXF-NFC-ENTITLEMENT-1` still open). ar/en `NFCReaderUsageDescription` strings exported; Android NDEF discovery and permission constants exported with Android 16 first-intent note `UNVERIFIED`.

## 0.3.0 (WN-07)

- Additive explicit `UNSUPPORTED` Huawei adapters `./wallet-huawei` and `./nfc-huawei` with `HUAWEI_WALLET_ADAPTER_STATUS` / `HUAWEI_NFC_ADAPTER_STATUS` and `HUAWEI_SUPPORT_RESEARCH` (official-page fetch evidence dated 2026-12-25, including readable vs unverified facts and mismatched/cookie-shell pages).
- No Google Mobile Services identifiers or GMS checks anywhere in the Huawei adapter path (source regex test enforced). `wallet_huawei` probe port on Huawei returns explicit unsupported probe result. Existing wallet and NFC subpaths unchanged.
