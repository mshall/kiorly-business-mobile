# iOS and iPadOS adapter `ios-visionkit` (DC-02, W365)

Adapter of the Kiorly Document Capture SDK for iPhone and iPad. It wraps Apple's `VNDocumentCameraViewController` (VisionKit, a system framework: no third-party scanner, no paid SDK, no network code) as a small Expo native module and exposes it through the `CaptureAdapter` interface of `@kiorly/document-capture`.

**Status: BUILT and FIXTURE_TESTED. Not DEVICE_VERIFIED.** Platform support for iOS is NOT claimed until a physical-device run (`DEVICE_TEST.md`, DC-14) passes. `detect()` answers from the device itself (`isSupported`), which is capability detection, not a support claim.

## Layout

| Path | What |
|---|---|
| `src/manifest.ts` | `IOS_MANIFEST`: id `ios-visionkit`, vendor `apple`, flavour `app-store` only, minimum iOS 13.0 |
| `src/adapter.ts` | `createIosVisionKitAdapter(options)`: `detect`, `scan`, `captureRaw`, `importFiles`, `release` plus `permissionStatus`, `discardPage`, `pageDetails`, `purgeStale` |
| `src/entry.ts` | `iosVisionKitEntry(options)`: registry entry, adapter module loaded on first capture call only |
| `src/native.ts` | bridge types (`KiorlyDocumentScannerNative`) and the default loader (`requireNativeModule`, called on first use) |
| `ios/*.swift`, `ios/*.podspec`, `expo-module.config.json` | the native module (`KiorlyDocumentScanner`), autolinked from this folder |
| `ios/Tests/` | Swift logic checks (Mac), simulator smoke (iOS runtime), see "Verification" |
| `../../../../plugins/document-capture-ios/` | Expo config plugin: camera usage string in ar, en, fr, es |
| `DEVICE_TEST.md` | what a physical iPhone and iPad must prove (input for DC-14) |

## Public API

```ts
import { iosVisionKitEntry, createIosVisionKitAdapter } from "<path to packages/document-capture/adapters/ios/src>";

registry.register(iosVisionKitEntry());          // flavour app-store only; nothing is loaded here
const adapter = await registry.load("ios-visionkit");   // loads the adapter module, still not the native module
const caps = await adapter.detect();             // first use: looks up the native module
const outcome = await adapter.scan({ requestId, mode: "DOCUMENT_SCAN", maxPages: 10, allowGalleryImport: false, locale: "ar" }, abortSignal);
```

* `detect()`: `nativeScanner` is `AVAILABLE` only when the device reports VisionKit support. Otherwise `UNAVAILABLE` with `unavailableReason` `SIMULATOR`, `OS_TOO_OLD`, `NO_CAMERA` or `COMPONENT_MISSING` (the binary has no native module: Android, web, Expo Go, an older dev client). `multiPage` is true when available; no `maxPages` (VisionKit has no limit option); `rawCamera`, `importFile`, `galleryImport` and `pdfOutput` are false (not provided by this adapter).
* `scan(req, signal)`: the mode policy runs first (`assertEntryAllowed`), so clinical-original, Aesthetics, 3D, DICOM and generic modes never reach native code; Swift refuses them again. Returns `COMPLETED` (pages: app-private `file://` URI, `image/jpeg` or `image/png`, byte size, pixel size, `origin: NATIVE_SCANNER`; metadata with the native transformations declared), `CANCELLED` (scanner closed or `AbortSignal`) or `FAILED` with a `CaptureError`: `PERMISSION_DENIED` (person said no at the prompt), `PERMISSION_BLOCKED` (denied or restricted earlier: Settings only), `SCANNER_UNAVAILABLE` / `DEVICE_UNSUPPORTED` (the shared SDK falls back to raw camera or import), `PAGE_LIMIT_EXCEEDED` (never silently truncated; nothing kept), `STORAGE_FULL`, `INTERNAL`.
* `captureRaw` and `importFiles` apply the mode policy and then return `SCANNER_UNAVAILABLE`: plain camera and gallery or file import are the shared SDK's job (or a later DC-02 slice), reported as `false` in `detect()`.
* `discardPage(ref)` deletes one page immediately (retake). `release(requestId)` deletes the request folder. `purgeStale()` deletes request folders older than 15 minutes (`TEMP_FILE_MAX_AGE_MS`); the adapter also calls it once when the native module first loads. `pageDetails(pageId)` returns the EXIF orientation of the saved page. `permissionStatus()` reads the camera permission without prompting.

## What the adapter does and does not do to the page

The page is the bitmap VisionKit returns, serialised once (JPEG at a fixed quality constant `ScanPolicy.jpegQuality = 0.92`, or PNG with `pageFormat: "png"`). There is no resize, crop, filter, rotation, metadata edit or PDF step in the adapter (a source test fails if image-processing APIs appear). VisionKit itself crops, corrects perspective and offers filters, and the app cannot see which filter the person chose, so `metadata.transforms` declares the superset (`CROP`, `PERSPECTIVE_CORRECT`, `ENHANCE_CONTRAST`, `FORMAT_CONVERT`, `RECOMPRESS`, all `by: NATIVE_SCANNER`). `byteSizeBefore` equals `byteSizeAfter` because VisionKit does not expose the untouched camera frame. **`originalRetained` is always `false`**: for `CONSENT_DOCUMENT` and `HISTORICAL_RECORD` (policy `retainOriginalAlongside`) the native scanner cannot keep an original; see the open question in the knowledge file `w365.md`.

JPEG quality 0.92 is a provisional constant; DC-06's benchmark owns the final value.

## Memory and temp files

Pages are encoded one at a time inside an `autoreleasepool` on a background queue; only plain values (handle, URI, sizes) are kept, never a `UIImage` or `Data`. Files live in `NSTemporaryDirectory()/kiorly-document-capture/<requestId>/<random handle>.<ext>`: app-private, excluded from backup, protection `completeUntilFirstUserAuthentication`, never in the photo library. Request ids (folder names) accept `[A-Za-z0-9_-]{8,64}` only; handles are generated natively.

## Integration (owned by DC-05, the `app.json`, `app.config.ts` and root `package.json` hot spot; this PR does not edit them)

1. `package.json` of the app: `"expo": { "autolinking": { "nativeModulesDir": "packages/document-capture/adapters" } }` (MEASURED: `expo-modules-autolinking resolve --platform apple` then lists `@kiorly/document-capture-ios`, pod `KiorlyDocumentCaptureIOS`, class `KiorlyDocumentScannerModule`; Android is unaffected because the module declares `platforms: ["apple"]`). Android and Huawei adapters can use the same folder.
2. `app.json` plugins: add `"./plugins/document-capture-ios"` **before** `expo-camera`.
3. Register `iosVisionKitEntry()` in the app's `AdapterRegistry` for the `app-store` flavour only.
4. A native rebuild is needed (EAS development or preview build). Not submitted anywhere by this work, no signing change.

## Verification (what ran, what could not)

| Check | How | Result |
|---|---|---|
| TypeScript adapter with mocked bridge, source guards, config plugin | `npx jest src/__tests__/document-capture/ios-` | FIXTURE_TESTED |
| `tsc --noEmit` of the whole app | `npm run typecheck` | BUILT |
| Swift policy and temp-file logic (59 checks) | `sh ios/Tests/run-logic-tests.sh` (host Swift) | FIXTURE_TESTED |
| Swift core against the real iOS SDK (VisionKit, AVFoundation, UIKit) | `xcrun swiftc -typecheck` for `iphonesimulator` and `iphoneos` | BUILT (compiles) |
| Real core on the iOS Simulator runtime | `sh ios/Tests/run-simulator-smoke.sh` | MEASURED: reports `SIMULATOR`, refuses clinical mode, document mode returns `SCANNER_UNAVAILABLE` |
| Expo module file (`KiorlyDocumentScannerModule.swift`) | compiled only against a syntax stub of ExpoModulesCore | CODE-READ against `expo-secure-store`, `expo-camera` and `expo-location` idioms; full pod build not run |
| Scanner UI, camera, pages, permissions on a device | `DEVICE_TEST.md` | UNVERIFIED (needs a physical iPhone and iPad) |
