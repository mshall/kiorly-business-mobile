# Changelog

## 0.1.0

- Initial pure TypeScript release (KUXF-11, CAP-07): class A-E policy with class E and online-only category refusal; class C draft form controller with server-baseline vs local-draft dirty tracking, debounce + max-wait coalesced idempotent autosave, bounded retry, compare-and-set conflict parking with human-confirmed resolution, human-confirmed `prepareSubmit` handoff object with stable idempotency key, vault/storage structural ports with strict encryption-at-rest and unreadable-data non-overwrite guards, Latin-digit input masks, kill switch `kuxf.smart_forms` (default ON) and `ar/en/fr/es` message keys/strings (`./testing` fakes entry, shared ESM specifier post-build and pack ESM/CJS smoke).
