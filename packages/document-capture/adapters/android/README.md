# Android adapter (`android-mlkit`), DC-03

Google ML Kit Document Scanner (`GmsDocumentScanning`) as an Expo native module `KiorlyDocumentCaptureAndroid`. **Google / `play-gms` builds only.** Contract: `packages/document-capture/src` (DC-01), runtime: DC-05. Specification: Clinic `_docs/document-capture/SDK_CONTRACT.md`, facts: `PLATFORM_FACTS.md`.

**Status (labels, nothing here is device evidence):** TypeScript = FIXTURE_TESTED (mocked bridge, jest). Kotlin = BUILT as source only: not compiled and not run (no Gradle or Android SDK in the authoring session), UNVERIFIED. Scanner behaviour on real devices = UNVERIFIED. **Platform support is not claimed**; `detect()` reports a healthy device as `UNVERIFIED` until `deviceVerified: true` is set after the DC-14 run.

## Layout
| Path | Purpose |
|---|---|
| `src/entry.ts` | registry entry (`androidMlkitEntry`, `registerAndroidMlkit`): manifest only, loads nothing |
| `src/adapter.ts` | `AndroidMlkitAdapter implements CaptureAdapter` plus `prepareScanner`, `prefetchScanner`, `onComponentState`, `sweepExpired`, `releaseAll` |
| `src/availability.ts` | pure availability rules (API 21, RAM, Play services, component) |
| `src/scanner-mode.ts` | scanner mode per capture mode, declared transformations |
| `src/strings.ts` | permission, download, fallback strings (ar, en, fr, es) |
| `android/` | Gradle library: `src/main` (module, temp store, pure `Logic.kt`), `src/gms` (the ONLY Google code), `src/stub` (no Google code), `src/test` (JVM unit tests) |
| `../../../../plugins/document-capture-android` | config plugin (flavour to Gradle property) and Metro block-list helper |

## Public API
```ts
registerAndroidMlkit(registry /* AdapterRegistry("play-gms") */, config?)   // throws ADAPTER_VENDOR_NOT_ALLOWED_IN_BUILD in every other flavour
createAndroidMlkitAdapter(config?): AndroidMlkitAdapter
// CaptureAdapter: detect() scan(req, signal?) captureRaw(req, signal?) importFiles(req, signal?) release(requestId)
// extras: prepareScanner(requestId, signal?) -> {ok, state, offlineLikely?}   explicit, consented first-use download with progress
//         prefetchScanner()                                                    deferred install (Wi-Fi/idle), call from the screen that will need it
//         onComponentState(listener) -> unsubscribe                            {state, percent?}
//         cameraPermission() / requestCameraPermission()                       Expo permission responses; strings via text(locale, key)
//         sweepExpired(maxAgeMs = 15 min), releaseAll()                        cleanup hooks (also native OnDestroy)
config: { deviceVerified=false, resultFormats=["JPEG"], componentDownload="ASK"|"AUTO", scannerModes (less invasive only), galleryImport=true, nativeLoader, clock }
```

## Behaviour
- **Mode policy.** `scan` calls `assertEntryAllowed(mode, "NATIVE_SCANNER")` first. Clinical originals, DICOM, aesthetics, calibrated 3D and generic import refuse before the native module is even looked up. Every declared transformation also passes `assertOperationAllowed`. `captureRaw` and `importFiles` never transform (metadata `transforms: []`, `originalRetained: true`).
- **Scanner mode.** `BASE` (crop, perspective, rotation) for stamp- or signature-bearing documents (ID, prescription, insurance, consent, historical); `BASE_WITH_FILTER` for plain documents; `FULL` (shadow, stain, finger removal) is never a default and an override can only lower the level.
- **Availability.** API >= 21; total RAM below 1.5 GB: refuse; 1.5 to 1.7 GB: attempt and let the vendor `UNSUPPORTED` decide (totalMem is below the marketed RAM); Play services must be `AVAILABLE`; camera present. Map: low RAM / old OS -> `DEVICE_UNSUPPORTED`; Play services / component -> `SCANNER_UNAVAILABLE`.
- **First-use download.** `ModuleInstall.areModulesAvailable` (API 23+, else the component state is unknown and the scanner is attempted). Missing component: `ASK` returns `SCANNER_COMPONENT_DOWNLOAD_REQUIRED` (the shared runtime offers file import or the consent step), `AUTO` downloads inside `scan` with progress. A network failure inside the flow returns the same code. The runtime's `planEntries` falls back to camera and file import.
- **Output.** JPEG pages (and an optional PDF) are copied as bytes into `cache/kiorly-document-capture/<requestId>/page-NNN.<ext>`: no re-encoding. `byteSizeBefore == byteSizeAfter` because the pre-scanner size is not observable. `originalRetained: false` for the native scanner (it returns only processed pages): see the open question below. Quality is `UNSUPPORTED` on every page (the adapter measures nothing).
- **Permissions.** The Google scanner runs inside Play services and, per the vendor overview, needs no app CAMERA permission (UNVERIFIED on device). The raw-camera path uses the system camera app and checks the CAMERA grant the host already declares; denied (can ask again) -> `PERMISSION_DENIED`, blocked -> `PERMISSION_BLOCKED`. The library manifest declares no permission.
- **Privacy.** No logging in Kotlin (guard test), generated file names only, request ids validated as short tokens (no path traversal), returned URIs must be inside the request's private temp folder, error codes only (no messages from the bridge).

## Build isolation (Google code never reaches a Huawei build)
1. **Gradle.** `build.gradle` links `play-services-mlkit-document-scanner` only when the property `kiorlyDocumentCaptureFlavor == 'play-gms'`; unset or anything else compiles `src/stub` (no Google class). Guard test checks every `com.google` line sits inside `if (gms)`.
2. **Registry.** manifest `vendor: google`, `allowedFlavors: ["play-gms"]`: registering in a Huawei, App Store, web or harmony registry throws before a loader exists. Loading is lazy (`require` inside `load`).
3. **Metro.** `plugins/document-capture-android/metro.js` `blockListFor(flavor)` blocks the adapter JavaScript for every flavour except `play-gms`.
4. **Static guard.** nothing outside the adapter, its plugin and its tests may reference the adapter path.

## Wiring (REQUESTED from DC-05 / W360, hot-spot files owned by them; this adapter does not edit them)
- `package.json`: `"expo": { "autolinking": { "nativeModulesDir": "./packages/document-capture/adapters" } }`, or a `file:` dependency on the adapter folder, so Expo autolinking finds `expo-module.config.json`.
- `app.json` plugins: `["./plugins/document-capture-android", { "flavor": "play-gms" }]` in the Google profile only (or env `KIORLY_DOCUMENT_CAPTURE_FLAVOR=play-gms` per EAS profile).
- `metro.config.js`: add `blockListFor(process.env.KIORLY_DOCUMENT_CAPTURE_FLAVOR)`.
- A flavour wiring file (play-gms only) calls `registerAndroidMlkit(registry)`; the Huawei profile has its own file and never references this folder.

## Open points (not decided here)
- **Original retention.** `CONSENT_DOCUMENT` and `HISTORICAL_RECORD` require the original next to the derived copy (`retainOriginalAlongside`), but the Google scanner returns only processed pages. This adapter reports `originalRetained: false`. DC-14/DC-16 decide: refuse the native scanner for those modes (use `captureRaw` plus SDK processing) or accept. Until decided the shared runtime should not treat the native scanner as satisfying `retainOriginalAlongside`.
- **Kotlin compile risk.** Names taken from the official pages (see `DEVICE_TEST_SCRIPT.md` section 0 for the exact list to confirm at first Gradle build): `OptionalModuleApi` implemented by `GmsDocumentScanner` (if not, the component state is `UNKNOWN` and Play services handles the download inside the scanner flow), `MlKitException.NETWORK_ISSUE`, `ModuleInstallStatusUpdate.InstallState.*`, Expo `OnActivityResult` and `Permissions.*` helpers.

## Licence and cost (read 26 Dec 2026 from the official pages, see the knowledge note)
ML Kit Terms of Service (developers.google.com/ml-kit/terms, last modified 14 May 2025): the page states no fee and no pricing; the overview page also does not say "free". Input is processed on device and not sent to Google; ML Kit may contact Google for bug fixes, updated models and hardware-acceleration compatibility, and sends usage and performance metrics; the app owner must inform users about that metrics processing under applicable law (store data-safety disclosures). No clause on medical use. No reverse engineering. **Cost of ML Kit: UNVERIFIED as a statement of "free"; no charge is described anywhere on the pages read.** Legal review of the terms (including the Google APIs Terms they incorporate) and of the store data-safety disclosure belongs to the founder's counsel; this adapter only claims what the pages state.
