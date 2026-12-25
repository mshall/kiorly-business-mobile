# Changelog: @kiorly/document-capture

Semver. A new capability or entry point is a minor. Nothing in 0.1.0 changed behaviour; `SDK_VERSION` moved to the new version (one line in `src/index.ts`, noted to the contract owner DC-01).

## 0.3.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.3.0 (and earlier) failed `import "@kiorly/document-capture"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.3.0 (DC-10 slice 1 / W409, plus DC-12 / W402), minor, additive

- `web` entry, live camera for desktop browsers: `LiveCameraController` (states IDLE, REQUESTING, LIVE, REVIEW, DONE, CANCELLED, FAILED), `createLiveCameraPort`, and the optional `WebHost.liveCamera`. getUserMedia with a constraint fallback chain and no audio, one permission prompt per refusal, the stream stopped on every exit (shoot, confirm, cancel, failure, abort, unmount, a stream that arrives after cancel), the still held in memory for review and handed over only by `confirm()`, nothing transformed (browser photo API first, else one frame at the camera's own size, quality 1 for clinical-original modes and 0.97 for paper-document modes), delegated and raw-camera-forbidden modes never open the camera. Where the browser honours the `capture` attribute (phones) the adapter still uses the OS camera through the file input; the live camera is the desktop path. `detect().rawCamera` is true when either exists. File names are still never read.
- Strings: the 21 `documentCapture.error.<CODE>` messages (the keys `CaptureError.messageKey` carries), `documentCapture.clinicalOriginalNotice` ("The file is kept exactly as captured"), and five live camera strings, in ar, en, fr, es. fr and es are MACHINE_DRAFT (`MACHINE_DRAFT_CAPTURE_LOCALES`). `CAPTURE_STRING_KEYS` now also lists these; a test checks every key in every locale.
- Includes the `ocr-handoff` entry that was unreleased on 0.2.0:

- `ocr-handoff` entry: `buildOcrHandoff`, a pure decision record that says whether an upload may be offered to the SERVER-SIDE document reading engine (W346), with page readiness, language hints (ar, en, fr, es) and four-language wording. Paper-document modes only; clinical originals, Aesthetics, calibrated 3D, DICOM and generic imports are never eligible. Always states that extraction is not verification (authenticity, identity, credential status and approval are not assessed). No OCR, no bytes, no text, no file names in the record; kill switch `enabled` defaults ON. Not exported from the contract entry; `SDK_VERSION` and the vendored tarball are unchanged until the next pack.

## 0.2.0 (shared SDK runtime, DC-05 / W360) minor, additive

Added, all in pure TypeScript with zero runtime dependencies and no native code:

- `runtime` entry: capability detection flow (`selectAdapter`: ordered platforms, lazy load, detect under a timeout, skip failing adapters, recorded attempts), entry planning from the mode policy and the capabilities (`planEntries`: native scanner, camera, import; UNVERIFIED scanners are not assumed; offline skips a scanner that needs a first-use download), plan execution with fallbacks (`runEntryPlan`), defence-in-depth outcome validation (`validateOutcome`), structured error normalisation, a pure SHA-256, mode to file type table, privacy-safe metrics (`CaptureMetrics`, allowlist only).
- `session` entry: multi-page session state machine (`reduceSession`: add, retake, delete, reorder, rotate, crop-adjust model, quality gate, prepare, upload, cancel, fail), quality-validation result model (`assessPageQuality`: ACCEPTABLE, WARNING, UNACCEPTABLE, UNSUPPORTED with hint codes, scope `LOCAL_HINT_ONLY`), hint strings in ar, en, fr, es, review view model (accessibility rules encoded once), temp-file sweeps (`sweepTempFiles`), and `CaptureSessionController` (adapter calls, quality, preparation, upload, cleanup on completion, cancel, failure, restart and screen close).
- `upload` entry: upload preparation (`prepareUpload`: delivery copies with image metadata stripped for JPEG and PNG, orientation kept; non-document modes are uploaded as captured and never rewritten; unmodified original kept as a separate part for consent and historical records), SHA-256 per part, idempotency key, resumable chunk plan, and `runUpload` (retry with backoff, resume from the server's received chunks, cancel) against an injected `UploadTarget`.
- `web` entry: `web` adapter (file input, browser camera capture where supported, PDF and image import) and a DOM host. It does not claim native-scanner parity: `nativeScanner` is UNAVAILABLE and `scan()` returns SCANNER_UNAVAILABLE.
- `react` entry: `useCaptureSession`, `useReviewViewModel`, `useCaptureController` (disposes, and so deletes temp files, on unmount). `react` is an optional peer dependency; there is no react-native import.
- Build: `npm run build` (CommonJS, ES modules and declarations in `dist/`), `npm run pack:vendor` (green build, tests, pack, smoke install, checksum).

Unchanged: modes, clinical-integrity policy, error codes, quality states, registry, adapter interface, and the 15 UI strings. Not included: native adapters (DC-02, DC-03, DC-04), benchmarks and thresholds (DC-06), image editing (an `EditApplier` is injected by a platform module).

Migration note for adapter authors: see the "Adapter interface" section of the README (`captureId` per capture call, `release` semantics).

## 0.1.0 (contract, DC-01 / W352)

Capture modes, clinical-integrity policy, quality states, structured errors, temp-file lifecycle, metadata and telemetry sanitising, lazy adapter registry and adapter interface, 15 UI strings in ar, en, fr, es.
