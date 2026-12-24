# Physical-device test script, Android adapter `android-mlkit` (for DC-14)

Purpose: turn the UNVERIFIED labels into evidence. Nothing in this folder has run on a device. **Platform support is claimed only when every required step below has a recorded PASS on a physical device.** The Android emulator and Play-services-less images cannot validate the real scanner UI and do not count.

Rules: synthetic documents only (printed test pages, invented names and numbers, a printed page with a dummy stamp and a handwritten dummy signature); no real patient, ID or prescription documents; no screenshots of real data; record device model, Android version, Play services version, RAM (`adb shell cat /proc/meminfo | head -1`), build id, build flavour, date, tester. Evidence format: DC-14 `DEVICE_TEST_MATRIX.md` (result PASS / FAIL / BLOCKED + one line, no document content).

## 0. Build check (before any device step, no device needed)
1. Gradle build of the app with `KIORLY_DOCUMENT_CAPTURE_FLAVOR=play-gms` compiles `src/gms` and `src/main`. First compile is the first real compile of the Kotlin: record every error. Names to confirm against the real SDK: `GmsDocumentScanner` is an `OptionalModuleApi` (else `componentAvailable` stays `UNKNOWN` by design), `MlKitException.NETWORK_ISSUE` and `.UNSUPPORTED`, `ModuleInstallStatusUpdate.InstallState.STATE_*`, `InstallStatusListener`, Expo `OnActivityResult` payload fields, `Permissions.getPermissionsWithPermissionsManager` / `askForPermissionsWithPermissionsManager`, `AppContext.reactContext`/`currentActivity`.
2. `./gradlew :kiorly-document-capture-android:testDebugUnitTest` runs `LogicTest` (7 tests) green.
3. Huawei flavour (`KIORLY_DOCUMENT_CAPTURE_FLAVOR=huawei-appgallery` or unset): build succeeds and the dependency report has NO Google artifact: `./gradlew :app:dependencies | grep -iE "play-services|com.google.mlkit"` prints nothing; the merged manifest has no Google Play services meta-data from this module; the JS bundle does not contain `KiorlyDocumentCaptureAndroid` (Metro block list).

## 1. Device matrix (minimum)
| Id | Device class | Why |
|---|---|---|
| A1 | recent mid-range, 4 GB+ RAM, current Android, Play services current | happy path |
| A2 | older device, API 21 to 23 (Android 5 to 6), if obtainable | minSdk edge: ModuleInstall needs API 23, component state UNKNOWN path |
| A3 | low-end, 2 GB RAM class (reports about 1.5 to 1.9 GB totalMem) | borderline RAM zone; record `totalRamBytes` from the probe and what the vendor does |
| A4 | low-end, 1 GB class (below the 1.5 GB floor) | adapter refuses with `DEVICE_UNSUPPORTED` before opening the scanner; also try forcing the call (debug build, bypass the pre-check) and record whether the vendor returns `UNSUPPORTED` |
| A5 | device with Google Play services disabled or very old (or a Play-services-less image) | `SCANNER_UNAVAILABLE`, fallback to import/camera, no crash |
| A6 | tablet or foldable (large screen, orientation changes) | UI not clipped, result not lost on rotation (activity recreation) |
| A7 | Huawei device without GMS running the Huawei flavour build | adapter absent, no GMS class loaded, app starts, capture falls back (DC-04 owns the Huawei adapter) |
All A1 to A5 are required for a LIVE_VERIFIED claim on Android; A6 and A7 required for "all Android".

## 2. Steps (run on each device that can run it; mark N/A with the reason otherwise)
Preconditions: debug or test-variant build with the Document Capture test screen (DC-09/DC-13 supply it), `deviceVerified` left `false` for the run (so the app opts in with `tryUnverifiedNative`).

**2.1 Probe and capabilities** (S1) Open the test screen: record the probe fields (`apiLevel`, `totalRamBytes`, `playServices`, `componentAvailable`, `hasCamera`) and the reported `nativeScanner`. Expected on A1: `UNVERIFIED` (not yet verified) with reason none. Confirm no scanner UI and no download started by opening the screen (lazy init).

**2.2 First-use download, online** (S2) Fresh install or `adb shell pm clear com.google.android.gms` is NOT allowed; instead use a device where the component is absent (new device, or after Play services storage clear by the tester on a test device only). Tap Scan with `componentDownload: "ASK"`: expect the consent step and `SCANNER_COMPONENT_DOWNLOAD_REQUIRED`. Accept: progress percent increases, completes, scan opens. Record the time and size of the download and whether mobile data was used.

**2.3 First-use download, offline** (S3) Same state, airplane mode: Scan returns the fallback signal (no hang, no crash), the UI offers "choose a file" and "take a photo", both work. Re-enable the network, retry: download then scan works.

**2.4 Scan one page, JPEG** (S4) Printed synthetic page on a table, normal light. Result: 1 page, `image/jpeg`, file under the app cache `kiorly-document-capture/<id>/`, `byteSize` plausible, `widthPx` and `heightPx` set, no entry in the gallery or Downloads (`adb shell ls /sdcard/DCIM /sdcard/Pictures` before and after: unchanged). Open the file: edges cropped, perspective corrected.

**2.5 Multi-page and page limit** (S5) `maxPages: 3`: scan 3 pages; the scanner must not allow a 4th. `maxPages: 1`: single page. `maxPages: 25` is capped at 20 (record the vendor behaviour at the limit). Re-order or delete a page inside the scanner UI if offered.

**2.6 JPEG and PDF** (S6) `resultFormats: ["JPEG","PDF"]`: JPEG pages plus one PDF, `application/pdf`, page count equals the number of pages. Open the PDF in a viewer. Compare the JPEG byte size with the file on disk: identical (no re-encode by the adapter).

**2.7 Scanner modes and stamps** (S7) Page with a dummy ink stamp and a handwritten dummy signature, plus a shadow on one corner: scan with `ID_DOCUMENT` / `PRESCRIPTION_SCAN` (BASE) and `DOCUMENT_SCAN` (BASE_WITH_FILTER). Record: stamp and signature intact in BASE, what the filter does in BASE_WITH_FILTER. Debug build only: `FULL` on the same page and record whether stamp or stain is removed (justifies keeping FULL out of defaults).

**2.8 Gallery import inside the scanner** (S8) `allowGalleryImport: true` then `false`: the gallery button appears and disappears. Import a synthetic photo.

**2.9 Cancel** (S9) Back button and close in the scanner: outcome CANCELLED, no temp directory left (`adb shell run-as <package> ls cache/kiorly-document-capture`). Cancel the system camera in `captureRaw` and the picker in `importFiles` the same way.

**2.10 Permission handling** (S10) Raw camera path (clinical original mode): CAMERA not granted: system dialog, Allow works. Deny once: `PERMISSION_DENIED`, rationale text shown (ar/en/fr/es), can retry. Deny with "don't ask again": `PERMISSION_BLOCKED`, "open settings" path works. Confirm the Google scanner (S4) works WITH CAMERA denied (the vendor statement that no app permission is needed is UNVERIFIED until this passes). Record the result either way.

**2.11 Import** (S11) File import: JPEG, PNG, PDF accepted; a `.txt` / `.html` file cannot be chosen or is rejected `MIME_NOT_ALLOWED`; more files than `maxPages` rejected. DICOM mode: `.dcm` (synthetic) accepted, bytes identical (sha256 before and after).

**2.12 Clinical-original refusal** (S12) With a clinical-original mode, the native scanner must never open: the UI path goes to camera or import only. Confirm by watching that no Google scanner activity starts (`adb logcat | grep -i documentscanner` shows nothing) and that the pixels of a raw capture equal the camera app's output (no crop, no filter).

**2.13 Lifecycle and cleanup** (S13) Rotate during the scanner flow, background and return, kill the app during the flow, low-memory kill (developer option "Don't keep activities"): no crash, result delivered or cleanly cancelled, no orphan files after the app restarts and calls `sweepExpired()` (files older than 15 min removed). After a successful upload (or `release`) the directory is gone. Storage nearly full (fill the device storage with a test file): `STORAGE_FULL`, retry works after freeing space.

**2.14 Privacy checks** (S14) `adb logcat` over S4 to S13 contains no file names, URIs of pages, or document text from this module (grep the module tag and the page file names). Telemetry events (if enabled) contain only the allowed keys. Network capture (proxy on a test device) during a scan with the component installed: no document bytes leave the device (the vendor states on-device processing; verify with the device offline: S4 must work in airplane mode once the component is installed).

**2.15 Accessibility and RTL** (S15) TalkBack on the consent, progress and error steps: every control has a name; progress is announced; Arabic locale mirrors layout and strings display correctly; font scale 200 % not clipped.

**2.16 Performance** (S16) Time from tap to scanner visible (warm, cold component), time to result for 1 and 5 pages on A1 and A3; peak memory via `adb shell dumpsys meminfo <package>` before and after. Record numbers only (no thresholds invented here).

**2.17 Lower-end cases** (S17, A3 and A4 specifically) Record the `totalRamBytes` the probe sees for each low-end device, the readiness verdict (`BORDERLINE_RAM` or `LOW_MEMORY`), and for BORDERLINE whether the vendor accepted (scan opens) or returned `UNSUPPORTED`. Output feeds a possible adjustment of `HARD_FLOOR_RAM_BYTES`. Also record: scan time on 2 GB, whether the scanner UI is usable, any out-of-memory kill.

## 3. Evidence and result mapping
- PASS on S1 to S6, S9 to S14 on A1 to A5 -> tracker status `DEVICE_VERIFIED` for `android-mlkit`; only then set `deviceVerified: true` (one place: the app's play-gms wiring) and move on to the store-build statuses (DC-15).
- Any FAIL: status stays `UNVERIFIED` or becomes `BLOCKED` with the exact step id; fix, rerun the step on the same device.
- Record unexpected vendor behaviour as a finding in the knowledge file; no document content, no personal data.
