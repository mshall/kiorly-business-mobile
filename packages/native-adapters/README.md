# `@kiorly/native-adapters` (WN-05 wallet 0.1.0, WN-06 NFC 0.2.0, WN-07 Huawei 0.3.0)

Adapter ports connecting `@kiorly/wallet` and `@kiorly/device-capabilities` to injected native module bridges. Pure TypeScript, zero runtime dependencies, `private: true` (consumed via vendored tarball). No native module is bundled here; apps pass the native bridge object supplied by their thin in-house native module.

## Entries
- `@kiorly/native-adapters` (`index`)
- `@kiorly/native-adapters/wallet-ios` (`createWalletIosPorts`)
- `@kiorly/native-adapters/wallet-android` (`createWalletAndroidPorts`)
- Shared export `createWalletCapabilityProbePorts(platform, bridge)` for `@kiorly/device-capabilities` wallet probe ports.

## Never-success-without-native contract
- Missing or malformed native bridge omits `canAdd`/`contains` so wallet `probeWallet` reports `unsupported` (`NO_NATIVE_PORT`) with `in_app_code` fallback; direct `ports.add` rejects with a clean generic error.
- `canAdd` returns `true` only on exact native `true`; `undefined` or throws map to `undefined` (never `available`).
- `add` returns `"added"` only when the native OS dialog method executed and resolved exact `"added"` (user added pass in OS sheet); native `"cancelled"` maps to `"cancelled"`; unexpected values or throws reject cleanly (never `"added"`).
- Cross-provider or mismatched token requests reject before any native method is called. Native error messages are replaced by generic codes so bridge errors never leak tokens or sensitive strings.
- Evidence level: `ADAPTER_BUILT` / `FIXTURE_TESTED` (fakes and real `@kiorly/wallet` + `@kiorly/device-capabilities` port functions in tests). Device verification is `UNVERIFIED` until human physical-device matrix rows exist.

## Library choice, licence and no-network / no-analytics review (WN-05)
- Library choice: **thin in-house native module bridge** (injected bridge interfaces `WalletIosNativeBridge` and `WalletAndroidNativeBridge`; native side maps to Apple PassKit and Google Wallet Android save flow in a dev-build native module). No third-party wallet npm library is added and no paid SDK is used.
- Licence check: **n/a for third-party npm libraries** because zero third-party packages are added or linked by this package (in-house source only under repository licence). OS SDK terms apply to the future app-side native module, not bundled here.
- No-network and no-analytics review: all package sources import only relative local files; package contains no network calls, sockets, analytics SDKs, storage writes, timers or console logging, and emits no telemetry events of its own. Enforced by `package-hygiene.test.ts`.

## NFC read adapters 0.2.0 (WN-06)
- Subpaths `@kiorly/native-adapters/nfc-ios` and `@kiorly/native-adapters/nfc-android` implement `@kiorly/nfc` `NfcPorts` (`platform`, `availability`, `scan`, `cancel` only). NFC capability constants in `@kiorly/nfc` are unchanged: read-only, no tag writing, no card emulation, no payment acceptance, no UID/serial read.
- Adapter output strips any extra native record fields (such as tag serial or UID fields) and keeps only `tnf`, `type`, and `payload` (converted to a `Uint8Array` copy when the native payload is byte-like). Record classification and handle validation stay in `@kiorly/nfc` `parseRecords` (foreign or malformed records become `invalid_tag`).
- iOS: `createNfcIosPorts(bridge, { isEntitled })` defaults `isEntitled` to `false` because register row `KUXF-NFC-ENTITLEMENT-1` is `NEEDS_FOUNDER_ACTION` until the Apple Account Holder completes entitlement assignment and profile regeneration (design section 14). While `isEntitled !== true`, `availability()` returns `"not_entitled"`, native sessions are never started (`scan` rejects), `probeNfc`/`createNfcReader` return `unsupported` `NOT_ENTITLED` with `manual_entry` fallback, and `nfc_reader` probe ports never report `available`.
- iOS usage description strings: `NFC_IOS_USAGE_DESCRIPTION` (`en` and `ar`) and key `NFC_IOS_INFO_PLIST_USAGE_KEY = "NFCReaderUsageDescription"`. Entitlement portal steps follow design section 14 (Apple Account Holder enables NFC Tag Reading capability on each App ID / Capability Requests tab if managed, regenerates provisioning profiles, records result so `isEntitled` can become `true`). Exact entitlement format key name stays UNVERIFIED until Apple documentation is confirmed; native host owns the entitlement plist entry.
- Android: `createNfcAndroidPorts` calls bridge `startNdefSession({ timeoutMs, discovery: "NDEF" })` (NDEF discovery only). Exports `NFC_ANDROID_MANIFEST_PERMISSION = "android.permission.NFC"` and `NFC_ANDROID_PLATFORM_FACTS` (`firstIntentNoticeAndroid16: "UNVERIFIED"` until a human physical-device run). Manifest permission wiring into native project happens when an Expo native module host is added; this pure package edits no manifest or `app.json`.
- Single-session guard inside each port factory prevents overlapping native sessions (iOS allows one active session); `cancel` forwards best-effort to native bridge. Native errors are rethrown as generic error codes without native message text.
- Evidence: `ADAPTER_BUILT` / `FIXTURE_TESTED`. Physical device verification (`WN-11`) is a human campaign and UNVERIFIED here.

## Huawei explicit UNSUPPORTED adapters 0.3.0 (WN-07)

- Subpaths `@kiorly/native-adapters/wallet-huawei` and `@kiorly/native-adapters/nfc-huawei` provide explicit `UNSUPPORTED` adapters (`HUAWEI_WALLET_ADAPTER_STATUS.status` and `HUAWEI_NFC_ADAPTER_STATUS.status` = `"UNSUPPORTED"`, evidence `UNVERIFIED`).
- **Huawei wallet**: `createWalletHuaweiPorts()` returns `WalletPorts` with `platform: () => "huawei"` and no `canAdd`/`contains` port, so `@kiorly/wallet` `probeWallet`/`addPass` return `unsupported` (`NO_NATIVE_PORT` when issuer port present) with `in_app_code` fallback; direct `ports.add` rejects. Nothing is issued or marked added.
- **Huawei NFC**: `createNfcHuaweiPorts()` returns `NfcPorts` with only `platform: () => "harmonyos"`, so `@kiorly/nfc` `probeNfc`/`createNfcReader` return `unsupported` (`PLATFORM`) with `manual_entry` fallback and never run a scan session.
- **Probes**: `wallet_huawei` probe port on Huawei and `nfc_reader` probe on Huawei both return explicit non-available results (`available: false` through `probeCapability`). `nfc_reader` remains the only NFC probe name.
- **No Google Mobile Services (GMS) in the path**: neither Huawei adapter file nor the research module contains `gms`, Google Play services identifiers or Google API availability checks (verified by strict source regex test). Any future native Huawei host must be built and verified on HMS-only physical hardware without GMS; that hardware run is a human campaign (`WN-11`) and UNVERIFIED here.
- **Official-page research evidence (fetched 2026-12-25 via generic read-only fetch and search; embedded in `HUAWEI_SUPPORT_RESEARCH` with full facts)**:
  | Source URL | Read status | Readable facts | What stays UNVERIFIED |
  |---|---|---|---|
  | `https://developer.huawei.com/consumer/en/hms/huawei-walletkit/` | `READABLE_MAIN_TEXT` | Lists wallet pass scenarios (loyalty, boarding passes, event tickets, transit); marketing claims one SDK and >90% live network device reach; footer shell had a Chinese system-error toast | Developer pass schemas/template ids for Kiorly closed templates; Egypt/KSA/UAE pass API availability and approval SLA; SDK version fit. Device reach is not country pass support |
  | `https://consumer.huawei.com/en/support/content/en-us16004923/` | `READABLE_TABLE` | Consumer Wallet card list: bank cards exclude Egypt; access cards include UAE not Egypt; loyalty/gift/coupon listed "Global" | Consumer app card table is NOT a developer Wallet Kit pass API country matrix; pass API regions unverified |
  | `https://developer.huawei.com/consumer/en/doc/hmscore-guides/guide-appendix-ux-0000001051368304/` | `READABLE_MAIN_TEXT` | Add to HUAWEI Wallet button style: black only `#FF1D1D1E`, 16px radius, 64px text | Pass type support and country availability not stated |
  | `https://developer.huawei.com/consumer/en/doc/hmscore-guides/overview-dev-android-0000001050071671` | `MISMATCHED_PAGE` | URL found under Wallet Kit search snippet returned Health Service Kit content (`DataController`, `HealthRecordController`) | Wallet Kit Android SDK overview/version matrix not read from this URL |
  | `https://developer.huawei.com/consumer/en/doc/hmscore-guides/web-usage-guide-0000001208219795/` | `SHELL_ONLY` | Only cookie-consent shell returned | Wallet Kit web claim flow body unreadable |
  | HMS NFC official-domain search | `SNIPPET_ONLY` | HarmonyOS `NfcController` state management reference snippets only; no HMS Android pass NFC adapter guide confirmed | HMS Android NfcAdapter path and HarmonyOS NEXT pass tag reading unverified without device runs |
