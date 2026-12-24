# Changelog

## 0.1.0

First release (KUXF-02, CAP-01). Pure TypeScript, zero runtime dependencies.

- GS1 element string parser (`parseGs1`, `gs1CheckDigitValid`, `toGtin14`), pinned to the pharmacy `inventory/gs1.ts` oracle cases.
- Code classifier (`classifyCode`) and router table (`routeForScan`, `DEFAULT_ROUTER_TABLE`), behaviour-identical to the Business `routeForScan` on a synthetic differential corpus; a symbology identifier in front of an element string now classifies as GS1.
- Scan debounce (`shouldAccept`, `createScanDebouncer`) and scanner ports (`ScannerPort`, `createScanSession`) with lazy native init and a kill-switch hook. No native adapter ships here.
- One QR encoder and SVG renderer (`encodeQr`, `qrToSvg`, `qrSvg`): byte mode, versions 1 to 40, levels L/M/Q/H, module-for-module and byte-for-byte equal to `qrcode` 1.5 (test oracle) for all 160 version and level combinations.
- ar/en/fr/es labels, kill-switch constant `kuxf.barcode` (`isBarcodeEnabled`, default ON).
- Telemetry rule: `telemetryFields` returns only the code kind and a length bucket; errors carry machine codes only.
