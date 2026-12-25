# Changelog

## 0.1.1 (W410) patch, build only

Native Node ESM: `dist/esm` relative specifiers now carry explicit `.js` / `/index.js` (shared post-build step `scripts/esm-explicit-specifiers.mjs`). 0.x.0 failed `import "<pkg>"` with `ERR_MODULE_NOT_FOUND` in a native ESM process. `dist/cjs`, `dist/types`, the exports map and runtime behaviour are unchanged apart from the version constant.

## 0.1.0 (KUXF-08, CAP-08)

First release. Pure TypeScript, zero dependencies.

- Print job model: idempotent job id from the caller's key, states QUEUED / RENDERING / PRINTING / DONE / FAILED / CANCELLED / SKIPPED, bounded attempts, crash recovery, purge.
- A retry re-renders from the stored snapshot and never re-posts the business transaction; `commitAndPrint` runs the transaction at most once per key.
- Template registry with three built-ins (`thermal.queue-ticket`, `thermal.payment-receipt`, `label.shelf`); ar, en, fr, es; RTL; numeral policy; deterministic dates.
- Thermal width rules for 58 mm (32 / 42 columns) and 80 mm (48 / 64), label stock sizes, printer profile registry (Epson TM-T20III, Star TSP143III: registry data, no hardware evidence).
- One PDF writer consolidating the Clinic and backend-components `bilingual-pdf` + `pdf-latin` (byte-for-byte parity proven by tests) and one text-receipt layout consolidating the Pharmacy `receipt-layout` and the workspace `thermal-width`.
- Ports: printer, job store, flag, logger, transaction, Arabic font bytes, deflate, QR matrix. Adapters: web (`@kiorly/printing/web`), Node (`@kiorly/printing/node`), fakes (`@kiorly/printing/testing`).
- Kill switch key `kuxf.printing`.

Deliberate differences from the product copies (each one tested):
1. Arabic text with no font throws `FONT_MISSING` instead of silently drawing nothing.
2. Arabic-Indic digits (U+0660..0669, U+06F0..06F9) are classed as digits, so a number keeps its order inside RTL text; the Clinic copy classes them strong-RTL and would reverse them. ASCII digits behave identically.
3. Dates in the built-in thermal templates come from the job's `issuedAt`, not the clock, so a reprint prints the same line.
4. Fixed-width receipts use the shared cell metric (combining marks take no cell, wide characters take two) and a localized total label (`totalLabel: "TOTAL"` reproduces the Pharmacy wording byte for byte).
