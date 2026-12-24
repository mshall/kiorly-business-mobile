# @kiorly/signature (v0.1.1): consent receipts and signature stroke model

CAP-11 of the Kiorly Universal Experience Framework (KUXF-12). Pure TypeScript, zero runtime dependencies, no native code, no UI, no network, no logging.

## What it is, and what it is NOT

It **records an acknowledgement**: who acknowledged what, when, which version of the text, in which language, and a hash of the exact text. Every receipt is labelled `RECORDED_ACKNOWLEDGEMENT` and carries `legalEquivalence: "NOT_ASSESSED"`.

- **No legal-equivalence claim.** Nothing here is, or may be shown to a user as, a legally binding signature, a legal e-signature or a qualified signature. Whether a recorded acknowledgement has legal effect in a market is a question for counsel (a human step) and, where needed, a trust-service provider through the existing `provider-esign` port. Until counsel verifies, wording stays "recorded acknowledgement".
- **The hash proves content integrity only.** `verifyReceipt` says the recorded fields (and, when you pass the text, the text) are unchanged since the hash was made. It does not prove identity, intent, or time. It is not a MAC or a signature: whoever can rewrite a stored receipt can recompute its hash, so store receipts append-only on the backend (see the Clinic unification proposal).
- **No personal data in a receipt** beyond opaque ids. There is no free-text field; unknown fields are refused on verification. Stroke points never enter a receipt, only a digest and counts.

## Pieces

| Piece | Where | Notes |
|---|---|---|
| Canonical text and hashing | `canonical.ts`, `sha256.ts` | NFC, line endings to LF, BOM and trailing blanks removed; control characters and lone surrogates rejected; fails closed if the engine cannot normalise. Domain-separated SHA-256, pure TS. |
| Receipt | `receipt.ts` | `buildReceipt`, `verifyReceipt`, `assertReceipt`. Methods `TAP_ACKNOWLEDGE` (accessible alternative) and `DRAWN_MARK`. Signer is the subject or a guardian. |
| Revocation and ledger | `ledger.ts` | `buildRevocation` (needs `{ online: true }`; offline class E), `ConsentLedger` (append-only reference, hash chain per tenant, subject and purpose), `verifyEntryChain` for stored rows. One-way: a revoked receipt never becomes active again; consent resumes only through a new receipt. |
| Stroke model | `strokes.ts` | Points, optional pressure and time, bounding box, minimum-ink validation, surface-independent normalisation and digest. `StrokeRecorder` redacts itself when printed or serialised and can `wipe()`. |
| Drawing surface port | `strokes.ts` | `SignatureSurfacePort` / `SurfaceHandle` / `StrokeSink`. The native view, WebView canvas or web canvas implements the port; this package imports none of them. |
| Consent text catalogue | `consent-text.ts` | ar, en, fr, es keyed by document, version, locale. No fallback to another language; drafts blocked where `allowDraft` is false; a registered version is immutable. The package ships **no** consent wording. |
| Interface strings and layout hints | `i18n.ts` | 18 keys in ar, en, fr, es (`MACHINE_DRAFT` until human review). `layoutHints`: layout mirrors for Arabic, the drawing surface and stored strokes never do. |
| Kill switch | `flags.ts` | `kuxf.signature`: absent means ON, explicit OFF hides the drawn-signature UI, a throwing evaluator means OFF. It never gates withdrawal. |
| Test helpers | `@kiorly/signature/testing` | `FakeSurface`, `syntheticSignature`, `recorderFor`. Synthetic data only. |

## Usage sketch

```ts
import { ConsentTextCatalogue, StrokeRecorder, buildReceipt, buildRevocation, ConsentLedger, isSignatureEnabled } from "@kiorly/signature";

const text = catalogue.resolve("record-sharing", "3", locale, { allowDraft: !isProduction }); // throws if missing or not approved
const recorder = new StrokeRecorder({ width, height });
const handle = await surfacePort.mount(recorder, { width, height }); // the app's native or web surface feeds the recorder
// ... person draws; recorder.validate() drives the "too small" hint ...
const receipt = buildReceipt({ receiptId, tenantRef, subjectRef, signer: { role: "SUBJECT", ref: subjectRef }, purpose: "RECORD_SHARING",
  document: { documentId: text.documentId, version: text.version, locale: text.locale, text: text.text },
  method: "DRAWN_MARK", strokes: recorder.capture(), recordedAtMs: now, prevHash: ledger.headHash(key) });
recorder.wipe(); handle.unmount(); // keep only the digest
// send `receipt` to the backend; the backend stores it append-only and adds its own received-at.
```

Withdrawal: `buildRevocation({ ..., receipt, reason: "SUBJECT_WITHDREW" }, { online })` and send it; show `consent.withdrawNeedsConnection` when offline. Do not queue it.

## Build, test, pack

`npm run build:signature`, `npm run pack:signature` (build, tests, `npm pack`, smoke install into an empty project, checksum, copy to `vendor/` with a `.sha256` file). Never run a bare `npm pack`. Tests: `src/__tests__/signature/`.

## Not verified here

- No device evidence. Drawing surfaces for iOS, Android (including without Google services), Huawei HarmonyOS and web are not built; the ink thresholds in `DEFAULT_INK_POLICY` are starting values to tune with device evidence (UNVERIFIED).
- `String.prototype.normalize` on Hermes (Android and iOS) is UNVERIFIED on device; the package fails closed if it is missing.
- The ar, en, fr, es interface strings are machine drafts awaiting human review. Consent wording itself is NEEDS_HUMAN (counsel).
