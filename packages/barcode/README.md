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
`npm run build:barcode`, then `npm run pack:barcode` (build, tests, `npm pack`, smoke install, tarball and sha256 into `vendor/`). Consume by pinned tarball: `"@kiorly/barcode": "file:vendor/kiorly-barcode-0.1.0.tgz"`.

## Migration (one product per PR, after release)
Replace the product copy with this package, keep the product's own tests as the acceptance check, delete the copy in the same PR: clinic/pharmacy/lab `qr-svg.ts` (use `qrSvg(url)`), dental/lab-specimens/account/marketplace/control-center QR producers, Business `scanRoute.ts` and `shouldAccept`, pharmacy `gs1.ts`.
