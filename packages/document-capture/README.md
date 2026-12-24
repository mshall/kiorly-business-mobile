# @kiorly/document-capture (contract, v0.1.0)

Platform-neutral contract of the Kiorly Document Capture SDK: capture modes, the clinical-integrity policy, quality states, structured errors, temp-file lifecycle, metadata and telemetry sanitising, the lazy adapter registry and the adapter interface.

- Canonical specification: Clinic repo `_docs/document-capture/SDK_CONTRACT.md` (this README does not repeat it).
- Zero runtime dependencies, no React Native or Expo import, no Google, Huawei, AWS or Marketplace code. Native adapters (`ios-visionkit`, `android-mlkit`, `huawei-hms`, `web`, `harmony`) are separate lazily loaded modules and are NOT part of this version.
- Tests live in `src/__tests__/document-capture/` (parametrised: every non-document mode x every transformation must throw `TRANSFORMATION_FORBIDDEN`).
- Consumed like `@kiorly/mobile-foundation`: `npm pack`, vendored tarball per consuming app. Packaging and a build step are owned by DC-04 (shared RN SDK).
