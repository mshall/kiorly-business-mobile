# Changelog

## 0.1.0 (KUXF-17, W423)
- First release (CAP-19 foundations). Pure TypeScript, zero runtime dependencies, no native code.
- Read only: `NFC_CAPABILITIES` is `{ read: true, write: false, cardEmulation: false }`. The tag UID is never read or returned.
- A tag yields one opaque handle (MIME record `application/vnd.kiorly.handle` or a URI record resolved by the app's link port); every other record is ignored; two different handles are refused; record count and payload size are capped.
- `createNfcReader`: one session at a time per native port set, bounded timeout (1 s to 60 s, default 20 s), cancel, in-flight lock released on every outcome.
- Purpose `clinical_identity` works only through the shared identity port; the handle is not returned in that case, only the opaque identity reference.
- Only ios and android are supported; web, harmonyos and unknown are `unsupported`; no entitlement, hardware or native port is `unsupported`; NFC off is `unavailable`. Every failure offers the `manual_entry` fallback. Support is never faked.
- `TagHandle` prints as `[tag]` in every string, JSON and inspect path. Results and events carry codes only.
- Messages in ar, en, fr, es (`NFC_MESSAGES`); fr and es are machine drafts.
- Kill switch key `kuxf.nfc` (contracts flag catalogue, default ON).
