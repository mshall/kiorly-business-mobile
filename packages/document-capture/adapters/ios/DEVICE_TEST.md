# Physical-device test script for the iOS adapter (input for DC-14)

Nothing in this file has been run. Until each row below has a recorded PASS on real hardware, the iOS adapter stays `BUILT, FIXTURE_TESTED` and **no iOS platform support is claimed**. VisionKit's document camera needs a physical camera: the simulator can only report `SIMULATOR` (already MEASURED, see README).

## Setup

* Devices: at least one iPhone and one iPad, one of them on the oldest iOS the app supports (floor 16.4 today). Record model and iOS version for every row.
* Build: an EAS development or preview build of the business app that includes the module (autolinking plus plugin wired by DC-05, adapter registered). Internal install only. No App Store or TestFlight submission, no signing change.
* Documents: printed SYNTHETIC pages only (DC-06 fixture generator: Arabic, English, French, Spanish, mixed direction, stamp, low contrast, a multi-page set of 6). Never a real patient or provider document. Test accounts and synthetic data only.
* Tools: Xcode Devices and Simulators (console, container download), Instruments (Time Profiler, Allocations) or the Xcode memory gauge, Settings app.
* Debug hook the build must expose for the tester (DC-05 test screen): buttons for `detect`, `scan(mode, maxPages)`, `abort`, `discardPage`, `release`, `purgeStale`, and a read-only list of files in `tmp/kiorly-document-capture` (names and sizes only).

## Evidence format

Per row: test id, device model, iOS version, build id and git SHA, PASS / FAIL / NOT RUN, one line of what was seen, and for failures the structured `CaptureError.code`. Screenshots only of synthetic pages. Console excerpts only after checking they contain no page content. Record under DC-14's `DEVICE_TEST_MATRIX.md`; DC-14 sets the tracker status (`DEVICE_VERIFIED` only when all required rows pass).

## Test rows

| Id | Check | Steps | Expected |
|---|---|---|---|
| D01 | Capability | Cold start, call `detect()` | `nativeScanner: AVAILABLE`, `multiPage: true`, no `unavailableReason`, `needsNetworkForFirstUse: false` |
| D02 | Prompt text, four languages | Fresh install (or reset permissions), set device language to ar, en, fr, es in turn, first `scan` | The system camera prompt shows the matching sentence from `plugins/document-capture-ios/camera-usage-strings.json`; base value is English when the device language is none of the four |
| D03 | Prompt: allow | Allow in the prompt | Scanner opens, no second prompt, `permissionStatus()` returns `AUTHORIZED` afterwards |
| D04 | Prompt: deny | Fresh install, deny | `FAILED PERMISSION_DENIED`, no scanner shown, no file; `permissionStatus()` returns `DENIED` |
| D05 | Denied earlier | After D04, `scan` again | `FAILED PERMISSION_BLOCKED` immediately (iOS does not ask twice); after enabling the camera in Settings the next scan works |
| D06 | Restricted | Screen Time: block the camera, `scan` | `FAILED PERMISSION_BLOCKED`, `permissionStatus()` returns `RESTRICTED` |
| D07 | One page | `scan(DOCUMENT_SCAN, maxPages 10)`, scan one synthetic page, Save | `COMPLETED`, 1 page, file exists under `tmp/kiorly-document-capture/<requestId>/`, extension `.jpg`, `image/jpeg`, pixel size plausible, opens and looks like the scanned page; nothing appears in the Photos app |
| D08 | Multi-page order | Scan the 6-page set | 6 pages in the order scanned, page count 6, distinct handles, `pageDetails` returns an orientation for each |
| D09 | Page limit | `maxPages 3`, scan 5 pages | `FAILED PAGE_LIMIT_EXCEEDED`, folder gone or empty, no partial pages delivered |
| D10 | Cancel in the system UI | Open scanner, tap Cancel | `CANCELLED`, no file left |
| D11 | Cancel by signal | Open scanner, trigger `abort` from the test screen | Scanner dismissed, `CANCELLED`, no file left |
| D12 | Retake | Scan 3 pages, `discardPage` on page 2 | That file is deleted at once, pages 1 and 3 remain and are still readable |
| D13 | Release | After D08, `release(requestId)`; call it twice | Folder deleted, second call is harmless |
| D14 | Stale purge | Scan, force-quit the app without releasing, wait past the age limit (use a build with `tempMaxAgeMs` of 60 s), relaunch, first scan or `purgeStale()` | The old request folder is deleted; the current request's folder is not |
| D15 | Clinical modes | Call `scan` with `CLINICAL_ORIGINAL`, `AESTHETICS_ORIGINAL`, `CALIBRATED_3D_CAPTURE`, `DICOM_ORIGINAL`, `GENERIC_FILE_IMPORT` | Each returns the policy error at once; the scanner never opens; no native call in the debug log |
| D16 | Orientation | Scan portrait and landscape pages, device held in each orientation | Saved image is upright when viewed; the recorded `exifOrientation` matches the file's EXIF tag (check with a metadata reader on the container copy) |
| D17 | No extra processing | Scan a page; compare dimensions and appearance with what the system scanner showed in its review step | The adapter changed nothing visible beyond serialisation; record file size per page |
| D18 | Memory | `scan` 20 pages (repeat the set), watch memory with Instruments Allocations or the Xcode gauge | Peak memory during saving does not grow with the page count (about one decoded page at a time). Record the peak in MB; no threshold is claimed beforehand |
| D19 | Lazy loading | Instruments (Time Profiler) or a signpost on app launch, then on first `scan` | No VisionKit or capture-session work before the first adapter call; record cold-start time with and without the module |
| D20 | Offline first use | Fresh install, airplane mode, `scan` | Works without network (confirms `needsNetworkForFirstUse: false`; if it fails, record the exact behaviour: this fact is UNVERIFIED today) |
| D21 | Interruption | Incoming call, lock the device, or switch apps while the scanner is open | No crash; outcome is `CANCELLED` or a valid result; no orphan files after `purgeStale()` |
| D22 | iPad | D07, D08, D10 on an iPad in portrait, landscape and Stage Manager / Split View | Scanner presents from the right window, result as on iPhone |
| D23 | Logs | Run D07 to D12 with the device console attached | No file names, paths, page content or personal data in any log line produced by the app or module |
| D24 | Low storage (optional) | Fill the device storage, `scan` | `FAILED STORAGE_FULL`, nothing left behind |
| D25 | File protection | After D07 lock the device, then (still locked, after one earlier unlock) read the file from a background task | Readable after first unlock (protection `completeUntilFirstUserAuthentication`); record behaviour before first unlock after reboot |
| D26 | Accessibility of the surrounding screens | VoiceOver on, RTL language: run D07 | The shared review UI (DC-05/DC-13) announces page count and has labelled controls; the system scanner itself is Apple UI, record only what is observed |

## Out of scope for this script

App Store and TestFlight submission, signing and entitlements, real documents, OCR, upload to a server, Android and Huawei adapters.
