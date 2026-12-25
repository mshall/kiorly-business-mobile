# Changelog

## 0.1.0

- First slice (KUXF-16, CAP-16 and CAP-29): clipboard copy helper over injected writer port; user-initiated paste with non-exported-brand `ExplicitPasteGesture` token (compile-time and runtime checked, one-shot reader never retained) and non-echoing text/digits/code validation; permission broker with strict native status mapping (unrecognized -> `unknown`, `isPermissionGranted` only for `granted`), `userInitiated: true` literal + runtime requirement and bounded single prompt; capability probe with explicit `unknown` absence-as-default (`available: false` unless explicitly available); kill switch `kuxf.device_capabilities` (default ON); `ar/en/fr/es` strings; `./testing` port spies/fakes and shared ESM specifier post-build + pack smoke.
