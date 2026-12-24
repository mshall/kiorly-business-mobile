# Document Capture processing and compression benchmark (DC-06)

Benchmark harness and adaptive-compression profile data for the Kiorly Document Capture SDK. **Synthetic fixtures only.** No real document, patient, clinic or identity is used or represented. Everything runs locally: no cloud, no paid service, no document content leaves the machine.

Results are labelled **MEASURED on synthetic fixtures on a developer machine**. They are not device measurements and not statements about real documents. Measured numbers live in the Clinic repo, `_docs/document-capture/benchmarks/`.

## Layout
| Path | What |
|---|---|
| `profiles.json` | Profile data (rungs, guards, targets, mode map, classifier thresholds, assumed network scenarios). Data only, no SDK runtime change. Cross-checked against the mode policy by `src/__tests__/document-capture/benchmark-profiles.test.ts`. |
| `src/pages.mjs`, `corpus.mjs`, `barcodes.mjs` | Synthetic page builders (A4 prose in en/fr/es/ar, dense lab tables with decimals and units, handwriting-like strokes, stamps, signatures, colour annotations, QR, Code 128, GS1-128, ID-card-like layout with fine patterns and MRZ). |
| `src/degrade.mjs`, `fixtures.mjs` | Capture degradations (perspective and rotation round trip, blur levels, glare, low light, sensor noise, JPEG quality) and the fixture plan. Deterministic: seed derived from the fixture name. |
| `src/processing.mjs` | Reference implementation of the profiles and the selector (sharp, mozjpeg). Passthrough copies bytes. |
| `src/metrics.mjs` | Structural proxies: active-window SSIM, gradient-energy ratio, chroma retention, QR (jsqr) and Code 128 decode. **Proxies, never OCR accuracy.** |
| `src/ocr.mjs` | Local Tesseract 5 through the Docker image already used for the W346 local-first engine (`kx-bench-tess`). Optional: skipped with a note when Docker or the image is missing. |
| `src/child.mjs` | One isolated latency and peak-RSS measurement (cold plus three warm runs, single-thread libvips). |
| `src/run.mjs`, `report.mjs` | Orchestrator (writes `results.json`) and Markdown report. |
| `test/*.test.mjs` | `node:test` unit tests (no Docker needed). |

## Run
```
cd packages/document-capture/benchmarks
npm install                      # jsqr only; sharp and qrcode come from the repository root
npm test                         # unit tests
node src/run.mjs --work=<scratch dir> --out=<results dir>          # full run (OCR needs Docker + kx-bench-tess)
node src/run.mjs --quick --work=<scratch dir> --out=<results dir>   # six small fixtures, no OCR, for smoke checks
node src/report.mjs <results dir>/results.json > REPORT.md
```
Delete the `--work` directory afterwards (generated fixtures and OCR scratch).

## Rules this harness follows
- Clinical originals, DICOM, wound/dermatology/dental/aesthetics photographs and calibrated 3D inputs are never transformed: the `PASSTHROUGH` profile is byte-identical (hash-verified in every run).
- Founder size targets are indicative bands. The guard wins over size and the result is flagged `OVER_TARGET_GUARD_WINS`; if no rung meets the guard, `GUARD_UNMET` returns the highest-fidelity rung.
- No percentage saving is quoted without the measured table that supports it.
- Not wired into CI or the app. Proposed wiring: Clinic mailbox REQUEST (DC-05 for runtime consumption, DC-15 for a CI job).
