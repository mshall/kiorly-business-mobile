# Changelog

## 0.2.1

Packaging fix (W394). The 0.2.0 `dist/esm` output had extensionless relative imports (`./errors`), so native Node ESM failed with `ERR_MODULE_NOT_FOUND` on `import "@kiorly/barcode"` and `"@kiorly/barcode/qr"` (and `/classify`, `/router`, `/scan`). The build now rewrites relative specifiers in `dist/esm` to explicit `.js` / `/index.js` files.

- No source or behaviour change: `dist/cjs`, `dist/types`, the `exports` map, compat outputs, the parity corpus (4113 texts, 5295 symbols) and the hash fixtures are unchanged.
- New test `esm-packed-entries.test.ts` imports every public entry of the PACKED tarball in native Node ESM and CJS processes; `pack:barcode` now smoke-tests native ESM too.

## 0.2.0

QR segmentation parity (KUXF CAP-01, W388). Answers the W381 finding: a product encoder calls `qrcode.create(string)`, which splits the text into numeric, alphanumeric and byte segments, so the 0.1.0 byte-only symbols differed (sometimes in version) from what the products print today.

- `encodeQr`, `qrSvg`: new option `compat: "qrcode"` (numeric, alphanumeric and byte segments, same version estimate, same graph weights, same tie breaks, same mask choice as `qrcode` 1.5.x) and `segmentation: "auto" | "byte"`. The default stays `byte`: no 0.1.0 output changes.
- `compat: "dental"` and `compat: "lab-specimens"`: byte mode with the dark-share rule of the dental portal and lab specimen label encoders (both differ from the library; about two symbols in a hundred took another mask).
- `QrCode.segments` lists the encoded segments (mode and count). New error code `INVALID_PAYLOAD` (compat mode only: empty text, unpaired surrogate).
- Zero runtime dependencies kept. Parity harness: corpus of 4113 texts (digits, upper case, mixed-case URLs, URLs ending in digits or letters, payment-link shapes with query strings and TLV content, Arabic and other UTF-8, capacity boundaries for all 40 versions and 4 levels, maximum lengths, empty, unpaired surrogates, seeded fuzz), 5295 symbol comparisons against the pinned library plus SVG byte checks for 6 configurations, and hash fixtures for the dental and lab specimen encoders.
- Not covered: `qrcode-generator` users (radiology portal, account dev IdP), PNG output.

## 0.1.0

First release (KUXF-02, CAP-01). Pure TypeScript, zero runtime dependencies.

- GS1 element string parser (`parseGs1`, `gs1CheckDigitValid`, `toGtin14`), pinned to the pharmacy `inventory/gs1.ts` oracle cases.
- Code classifier (`classifyCode`) and router table (`routeForScan`, `DEFAULT_ROUTER_TABLE`), behaviour-identical to the Business `routeForScan` on a synthetic differential corpus; a symbology identifier in front of an element string now classifies as GS1.
- Scan debounce (`shouldAccept`, `createScanDebouncer`) and scanner ports (`ScannerPort`, `createScanSession`) with lazy native init and a kill-switch hook. No native adapter ships here.
- One QR encoder and SVG renderer (`encodeQr`, `qrToSvg`, `qrSvg`): byte mode, versions 1 to 40, levels L/M/Q/H, module-for-module and byte-for-byte equal to `qrcode` 1.5 (test oracle) for all 160 version and level combinations.
- ar/en/fr/es labels, kill-switch constant `kuxf.barcode` (`isBarcodeEnabled`, default ON).
- Telemetry rule: `telemetryFields` returns only the code kind and a length bucket; errors carry machine codes only.
