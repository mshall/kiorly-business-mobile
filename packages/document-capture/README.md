# @kiorly/document-capture (contract plus shared runtime, v0.2.0)

The Kiorly Document Capture SDK, platform neutral part: the contract (DC-01), and the shared runtime on top of it (DC-05): capability detection and adapter selection with fallbacks, the multi-page session state machine, the quality-validation result model, upload preparation, privacy-safe metrics, a `web` adapter and optional React hooks. No native code, zero runtime dependencies, no Google, Huawei, AWS or Marketplace code.

- Canonical specification: Clinic repo `_docs/document-capture/SDK_CONTRACT.md` (this README does not repeat it). Runtime decisions are in `CHANGELOG.md` and in the code comments of each file.
- Tests: `src/__tests__/document-capture/` (pure TypeScript, synthetic fixtures only, no device).
- Consumed like `@kiorly/mobile-foundation`: a vendored tarball per consuming app. Build and pack: `npm run build:document-capture`, `npm run pack:document-capture` (build, tests, `npm pack`, smoke install, checksum, copy to `vendor/` with a `.sha256` file). Never run a bare `npm pack`.

## Entry points (import only what you need, each is separately tree-shakable)

| Entry | Contents | Needs |
|---|---|---|
| `@kiorly/document-capture` | modes, clinical-integrity policy, quality states, errors, registry, adapter interface (contract) | nothing |
| `.../runtime` | `selectAdapter`, `planEntries`, `runEntryPlan`, `validateOutcome`, `sha256Hex`, `FileSystemTempStore`, `CaptureMetrics`, mime table, error normalisation | nothing |
| `.../session` | `reduceSession`, `CaptureSessionController`, `assessPageQuality`, view model, hint strings, `sweepTempFiles` | nothing |
| `.../upload` | `prepareUpload`, `runUpload`, `planChunks`, metadata stripping | nothing |
| `.../web` | `createWebCapture` (adapter plus store), `createDomWebHost`, live desktop camera (`LiveCameraController`, `createLiveCameraPort`) | a browser (injected) |
| `.../react` | `useCaptureController`, `useCaptureSession`, `useReviewViewModel` | optional peer `react` |

## Flow

1. Register adapters lazily per build flavour (`AdapterRegistry`); `selectAdapter(registry, ["android", "web"], { mode })` loads the first adapter whose `detect()` reports a usable path (timeout, failures recorded, nothing assumed). A scanner reported `UNVERIFIED` is not used unless the caller opts in.
2. `new CaptureSessionController({ request, selection, store, quality, metrics })`. `capture()` runs the entry plan (scanner, camera, import) with fallbacks; each capture call uses its own request id (`<session>.<n>`) so releasing a failed attempt never deletes accepted pages.
3. Review: delete, reorder, retake, rotate and crop-adjust (the edit model; applied at preparation by an injected `EditApplier`), quality hints. An UNACCEPTABLE page blocks `confirm()` unless the owner enabled the person override.
4. `confirm()` prepares the upload; `upload(target)` sends it through the app's `UploadTarget` and resumes after a retryable failure.
5. Every end (completed, cancelled, failed, screen close) deletes all temp files and releases the adapter. On app start call `sweepTempFiles(store, { nowMs, startup: true })`.

## Rules the code enforces (tests prove each)

- Clinical integrity: a non-document mode refuses every transformation, edit and scanner, and is uploaded exactly as captured. An adapter that reports a transformation for such a mode is rejected (`validateOutcome`) and its files released.
- Delivery copies: for document modes the uploaded file is a copy with image metadata removed (JPEG and PNG; orientation kept); PDF, HEIC and WebP are flagged `metadataStrippedBySdk: false` for server-side stripping. Consent and historical records also keep the unmodified original as a separate part. File names are generated.
- Quality results are local hints (`scope: "LOCAL_HINT_ONLY"`), never a statement about authenticity, validity or clinical correctness. No threshold is invented here: without a measurement or a threshold from the DC-06 benchmark a check is UNSUPPORTED (not measured). For non-document modes an image-quality score can warn but never block.
- Privacy: metrics use the contract allowlist only (no ids, names, content, locations); errors carry codes and i18n keys, never messages or paths; nothing in this package logs.

## Adapter interface (what DC-02, DC-03 and DC-04 implement)

Contract (`src/types.ts`, owned by DC-01, unchanged in 0.2.0):

```ts
interface CaptureAdapter {
  readonly manifest: AdapterManifest;                       // { id, platform, vendor, allowedFlavors, minOsVersion? }
  detect(): Promise<CaptureCapabilities>;
  scan(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome>;       // native document scanner (document modes only)
  captureRaw(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome>;  // plain camera, no scanner processing
  importFiles(req: CaptureRequest, signal?: AbortSignal): Promise<CaptureOutcome>; // gallery or file picker
  release(requestId: string): Promise<void>;                // delete every temp file created for that request, idempotent
}
```

What the runtime relies on (an adapter that breaks one is caught by `validateOutcome` or the tests):

1. `detect()` is honest: `nativeScanner` is `AVAILABLE` only after the platform check passed on the device (VisionKit `isSupported`, ML Kit availability and RAM, HMS), `REQUIRES_COMPONENT_DOWNLOAD` when a first-use download is needed, `UNAVAILABLE` with an `unavailableReason` otherwise, `UNVERIFIED` until a device run proves support. It must not throw for an unsupported device and finishes within a few seconds (the runtime times out at 5 s). `maxPages` and `multiPage` describe the scanner, `rawCamera` and `importFile` the other paths.
2. `req.requestId` identifies one capture call (the session adds `.<n>`). Every file an adapter creates carries it in `TempFileRef.requestId`, lives in app-private storage, and `release(requestId)` deletes exactly those files (never other requests'). Use `FileSystemTempStore.adopt(requestId, scannerOutputPath, mime)` to take over a scanner's output file; the store directory is app-private cache.
3. `req.maxPages` is the number of pages still free; return no more (a larger result is rejected with `PAGE_LIMIT_EXCEEDED`). A scanner that returns pages one by one for a multi-page request is fine: the session calls again.
4. Call `assertEntryAllowed(mode, path)` and, before any byte-changing step of your own, `assertOperationAllowed(mode, op)`. Report every transformation the platform scanner applied in `metadata.transforms` (`by: "NATIVE_SCANNER"`); never report one for a mode that forbids it, and never call `scan` for such a mode.
5. Outcome mapping: user dismissed the scanner -> `{ status: "CANCELLED" }`; permission refused -> `FAILED` with `PERMISSION_DENIED` (retryable) or `PERMISSION_BLOCKED` (open settings); scanner or component unavailable -> `SCANNER_UNAVAILABLE`, `SCANNER_COMPONENT_DOWNLOAD_REQUIRED` or `DEVICE_UNSUPPORTED` (the runtime falls back to the camera and then to import); anything else -> a `CaptureError`, never a raw platform error or message (the runtime turns unknown throws into `INTERNAL` and drops the message).
6. Pages: `CapturedPage` with a `TempFileRef`, the real `mime`, the real `byteSize`, optional pixel size, and `origin`. `quality` may stay empty: the session assesses quality from the page and from an optional app-supplied measuring module.
7. Vendor independence: an adapter module imports its platform dependency only inside the loader that the registry calls on first use, declares its `vendor` and `allowedFlavors`, and is never imported by core, by another adapter or by the web adapter. A Huawei build contains no Google code and the Google build none from Huawei.
8. Lifecycle: honour `signal` (abort means stop and return `CANCELLED`), never keep a reference to document bytes, never log or emit file names, paths or content.

The web adapter (`createWebCapture`) is the reference implementation of this interface for a platform without a native scanner: read `src/web/web-adapter.ts`. It does not claim parity with a native scanner (no crop, deskew or enhancement).

## Not in this package

Native adapters (DC-02 iOS, DC-03 Android, DC-04 Huawei and HarmonyOS), image editing (an `EditApplier` from a platform module), measuring of blur, glare and skew and the benchmark that sets thresholds (DC-06), OCR (extraction stays server side), the React Native screens (DC-13 UX spec first), binding of `FileSystemPort` to a concrete file system (a few lines in the app or in a platform adapter module).

## Live camera on the web (0.3.0)

`WebHost.liveCamera` (optional) is the desktop webcam path. `createLiveCameraPort({ env, host, present })` builds it: `env` is the browser's `navigator.mediaDevices`, `ImageCapture` and a canvas factory, `present(controller)` is the screen's hook that shows the viewfinder. The screen subscribes to the `LiveCameraController`, binds its `<video>` with `attach`, and calls `shoot()`, `retake()`, `confirm()` and `cancel()`. Browsers that honour the `capture` attribute keep the OS camera (file input); the live camera is used only where `cameraCapture` is false. Behaviour is fixed by tests: the camera is requested only after the screen starts it, one permission prompt per refusal, the stream stops on every exit, nothing is handed over before `confirm()`, nothing is transformed (frame quality 1 for clinical originals, 0.97 for paper documents), modes that forbid the raw camera or delegate capture never open it, file names are never read.
