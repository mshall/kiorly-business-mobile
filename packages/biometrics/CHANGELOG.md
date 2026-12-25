# Changelog: @kiorly/biometrics

Semver. A new capability or entry point is a minor.

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-03 / W370, CAP-02) first release

Pure TypeScript, zero runtime dependencies, no native code, no React.

- `lock` entry: screen-lock policy (`shouldLock`, `normalizeGraceSeconds`, `parseEnabled`) and `LockController` (init, cold start locked, background grace, enable/disable with proof, lockout, vanished enrolment, unreadable settings, kill switch, `resetAfterServerSignIn`). Same preference keys and 30 s default as the Business app, so adoption keeps user settings. A successful unlock returns a `LocalUnlockResult` (assurance `DEVICE_LOCAL`, scope `SCREEN_LOCK`).
- `step-up` entry: `StepUpRequirement`, `StepUpChallenge`, `StepUpAssertion`, `StepUpVerdict`, strict parsers, `runStepUp` / `ensureStepUp`, unforgeable `StepUpGrant`, `satisfiesStepUp`, `requireStepUp`, `StepUpGrantStore`, `bindGrantsToLock`. Server-verified assurance only (`PASSKEY_UP`, `PASSKEY_UV`, `PRIVILEGED_MFA`).
- Root entry: assurance levels, the biometric port (`BiometricPort`, enumerated `PromptOutcome`, `guardPort`, `sanitizePromptOutcome`), `createLazyBiometricPort`, constants, ar/en/fr/es strings.
- `expo` entry: adapter over an injected `expo-local-authentication` module (structural type, no import). `strings` entry and `testing` entry (fakes).
- Kill switch key `kuxf.biometrics` (constant; registered in the contracts flag catalogue by the same increment). OFF bypasses the lock layer only; it never relaxes a step-up requirement.

Guarantees tested: no biometric data in any type or log path; a local unlock can never satisfy a step-up (compile-time, runtime and structural tests); every error, timeout and malformed answer is a denial; device-bound fallbacks fail closed.

Not included: native passkey client (needs a development build and device evidence), the Business app lock refactor (phase B, `src/auth/lock.tsx` untouched), backend step-up endpoints (REQUEST to the identity owner), UI.
