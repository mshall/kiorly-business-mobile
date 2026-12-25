# `@kiorly/native-adapters` 0.1.0 (WN-05)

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
