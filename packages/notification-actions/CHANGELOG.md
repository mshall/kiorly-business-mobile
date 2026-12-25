# Changelog

## 0.1.0

- Initial pure TypeScript release (KUXF-18, CAP-18): closed category model and opaque action id validation; quiet lock-screen payload builder with closed input keys, static non-placeholder localized strings and links built verbatim via injected deep-links `build()` port (real deep-links oracle + tarball smoke tests); tap routing that ignores tap text fields and resolves links via deep-links `resolve()`; opaque class B ack operations with injected atomic claim ledger (`claim` error fails closed without send) replay-safe by `idempotencyKey`; kill switch `kuxf.notification_actions` (default ON); `ar/en/fr/es` strings; `./testing` spies/fakes and shared ESM specifier post-build.
