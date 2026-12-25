# Changelog

## 0.2.0

- Additively adds wallet probe names `wallet_apple`, `wallet_google`, `wallet_huawei` to `CapabilityName`, `CAPABILITY_NAMES` (10 -> 13) and `CapabilityProbePorts` for wallet adapters (WN collision note). `nfc_reader` remains the single NFC probe (no second NFC probe added). Default probe behaviour unchanged: missing probe port returns `unknown` / `adapter_missing` (`available: false`), kill switch `kuxf.device_capabilities` unchanged.
## 0.1.0

- First slice (KUXF-16, CAP-16 and CAP-29): clipboard copy helper over injected writer port; user-initiated paste with non-exported-brand `ExplicitPasteGesture` token (compile-time and runtime checked, one-shot reader never retained) and non-echoing text/digits/code validation; permission broker with strict native status mapping (unrecognized -> `unknown`, `isPermissionGranted` only for `granted`), `userInitiated: true` literal + runtime requirement and bounded single prompt; capability probe with explicit `unknown` absence-as-default (`available: false` unless explicitly available); kill switch `kuxf.device_capabilities` (default ON); `ar/en/fr/es` strings; `./testing` port spies/fakes and shared ESM specifier post-build + pack smoke.
