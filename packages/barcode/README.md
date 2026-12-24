# @kiorly/barcode

Shared barcode and QR capability (KUXF CAP-01). Pure TypeScript, no runtime dependencies, independent semver, selective imports.

| Entry | Contents |
|---|---|
| `@kiorly/barcode/gs1` | `parseGs1`, `gs1CheckDigitValid`, `toGtin14` |
| `@kiorly/barcode/classify` | `classifyCode`, `telemetryFields`, `CodeKind` |
| `@kiorly/barcode/router` | `routeForScan(raw, products, table?)`, `DEFAULT_ROUTER_TABLE` |
| `@kiorly/barcode/scan` | `shouldAccept`, `createScanDebouncer`, `ScannerPort`, `createScanSession` |
| `@kiorly/barcode/qr` | `encodeQr`, `qrToSvg`, `qrSvg`, `svgToDataUri` |
| `@kiorly/barcode/i18n` | ar/en/fr/es labels, `barcodeLabel` |
| `@kiorly/barcode/flag` | `BARCODE_FLAG_KEY` (`kuxf.barcode`), `isBarcodeEnabled` |

## Rules
- Native scanning stays behind `ScannerPort`. This package ships no camera code; an Expo, web or Huawei Scan Kit adapter implements the port and is created lazily by the factory passed to `createScanSession`.
- Scan payloads are never logged. Errors carry machine codes only. Use `telemetryFields(classifyCode(raw))` (kind and length bucket) if a metric is needed.
- QR payloads are links or codes only, never patient data.
- Kill switch `kuxf.barcode`: default ON, only an explicit `false` disables (`createScanSession({ enabled })`).
- No Marketplace dependency. Platform claims (iOS, Android, Huawei, web camera) need device evidence from the adapter that implements the port.

## Build and vendor
`npm run build:barcode`, then `npm run pack:barcode` (build, tests, `npm pack`, smoke install, tarball and sha256 into `vendor/`). Consume by pinned tarball: `"@kiorly/barcode": "file:vendor/kiorly-barcode-0.2.1.tgz"`.

## QR: which option replaces which product encoder (0.2.0)
`encodeQr` keeps its 0.1.0 default (one byte segment). A product that must not change a symbol passes the option of the encoder it replaces. The symbols are then identical (version, mask, every module; SVG byte for byte), proved in `src/__tests__/barcode/qr-parity.test.ts` against the pinned `qrcode` 1.5 library and in `qr-products.test.ts` against hash fixtures of the two encoders that are not built on it.

| Product encoder being replaced | Option | Notes |
|---|---|---|
| `qrcode.create(string, { errorCorrectionLevel: "M" }).modules` (Business `PayQr`, patient `QrCode`, Clinic `bilingual-pdf.ts`, marketplace `growth-toolkit-core.ts`, the QR matrix port of `@kiorly/printing`) | `encodeQr(text, { ecc: "M", compat: "qrcode" }).modules` | `modules[row][col]` is a boolean (the library returns 0 or 1 through `get(row, col)`). |
| `qrcode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 4, color })` (`qr-svg.ts` in Clinic, pharmacy and lab, the passport portal) | `qrSvg(url, { ecc: "M", compat: "qrcode", margin: 4, color, background })` | Synchronous. Same bytes. PNG (`toBuffer`, `toDataURL`) is not provided: keep `qrcode` for PNG. |
| Dental portal `qr.ts` (byte mode, level M, versions 1 to 10) | `encodeQr(text, { ecc: "M", compat: "dental" })` | Keep the product's own `QR_MAX_BYTES` check and its own SVG writer (its path syntax differs from `qrToSvg`). |
| Lab specimen label `qr.ts` (byte mode, level M, versions 1 to 6) | `encodeQr(text, { ecc: "M", compat: "lab-specimens" })` | Same two notes. |
| `qrcode-generator` (radiology portal, account dev IdP) | none: NOT covered | Another library with its own mask scoring and string handling; no parity claim. |

Behaviour of `compat: "qrcode"` that differs from the 0.1.0 default on purpose: empty text and text with an unpaired surrogate throw `BarcodeError` `INVALID_PAYLOAD` (the library throws too); the level defaults to `M` like the library. `segmentation: "auto"` alone gives the same symbols but accepts empty text. The default (`byte`) is unchanged, so no 0.1.0 consumer output changes.

## Migration (one product per PR, after release)
Replace the product copy with this package, keep the product's own tests as the acceptance check, delete the copy in the same PR, using the option from the table above: clinic/pharmacy/lab `qr-svg.ts`, dental and lab-specimens QR producers, marketplace `QrImage.tsx` (SVG users only), Business `PayQr` and `scanRoute.ts` and `shouldAccept`, pharmacy `gs1.ts`.
