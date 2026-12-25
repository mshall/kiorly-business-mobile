# Changelog: @kiorly/signature

Semver, independent of every other Kiorly package.

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-12 / W376, CAP-11) first release

- Consent receipt shape (schema `kiorly.consent-receipt/1`): receipt id, tenant, subject, signer (subject or guardian), optional captured-by and witness, purpose, scopes, document id, version, locale and content hash, capture method, ink evidence (digest and counts only), recorded-at, optional expiry, hash chain link, label `RECORDED_ACKNOWLEDGEMENT`, `legalEquivalence: NOT_ASSESSED`. Opaque ids only, no free-text field.
- Canonical content hashing: NFC, LF line endings, domain-separated pure TypeScript SHA-256; fails closed when the engine cannot normalise.
- `verifyReceipt` / `assertReceipt`: integrity only (the result says so in its `scope`).
- One-way, auditable revocation (`buildRevocation`, schema `kiorly.consent-revocation/1`, reason codes only, needs a connection) and an append-only reference `ConsentLedger` with a hash chain and `verifyEntryChain`.
- Signature stroke capture model: points, optional pressure and time, bounding box, minimum-ink validation (`DEFAULT_INK_POLICY`, UNVERIFIED starting values), surface-independent digest, self-redacting `StrokeRecorder`, and the `SignatureSurfacePort` that a native or web drawing surface implements.
- ar, en, fr, es interface strings (machine drafts), RTL-safe layout hints, consent text catalogue with no language fallback, kill switch `kuxf.signature` (never gates withdrawal).
- `@kiorly/signature/testing`: fake surface and synthetic signatures.

Not included: any native or web drawing surface, any backend, any stored wording, any claim of legal effect.
