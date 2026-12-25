# Changelog

## 0.1.0

- Initial WN-05 slice: `createWalletIosPorts`, `createWalletAndroidPorts` and `createWalletCapabilityProbePorts` over injected native wallet bridges; strict never-success-without-native contract, clean error mapping and `in_app_code` compatibility through `@kiorly/wallet`; zero runtime dependencies; entries `.`, `./wallet-ios`, `./wallet-android`, `./package.json`.

## 0.2.0 (WN-06)

- Additive NFC read adapters `./nfc-ios` and `./nfc-android` plus `createNfcCapabilityProbePorts` using existing `nfc_reader` probe name; `createWalletIosPorts` and `createWalletAndroidPorts` unchanged.
- iOS defaults to `not_entitled` until `isEntitled: true` is explicitly supplied (founder entitlement action `KUXF-NFC-ENTITLEMENT-1` still open). ar/en `NFCReaderUsageDescription` strings exported; Android NDEF discovery and permission constants exported with Android 16 first-intent note `UNVERIFIED`.
