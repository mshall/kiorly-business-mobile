# @kiorly/printing 0.1.1

Kiorly printing and labels (KUXF CAP-08). Independent semver, vendored by tarball (`vendor/kiorly-printing-0.1.0.tgz` + `.sha256`), no runtime dependencies, no Marketplace dependency. Kill switch: `kuxf.printing` (contracts flag catalogue).

Status labels (see Clinic `_docs/kuxf/EXECUTION_TRACKER.md`): BUILT and FIXTURE_TESTED. No printer, AirPrint, Android print service or label printer has been exercised: platform and hardware support is UNVERIFIED until a device report exists.

## The one rule

**A print retry re-renders the document. It never re-posts the business transaction.**

```ts
const queue = createPrintQueue({ printer, pdfPorts, flags, logger });

const r = await queue.commitAndPrint({
  idempotencyKey: suggestIdempotencyKey({ documentRef, templateId, paper, locale }),
  transaction,                       // your port: commit({ idempotencyKey }) -> { documentRef, data }
  print: { templateId: "thermal.payment-receipt", locale: "ar", paper: "thermal-80" },
});
// r.transaction === "COMMITTED_NOW" and r.print === "FAILED" (printer offline)
await queue.retry(r.job.id);         // renders again from the stored snapshot, prints; transaction is not touched
```

- `commitAndPrint` calls `transaction.commit` at most once per key. A second call with the same key (restart, double tap, concurrent taps) finds the job record and only moves the print side.
- If the commit throws, no job exists and the error propagates unchanged. If the commit succeeds but the print request is unusable, the key is consumed with a final FAILED record: it is never committed again.
- Your backend must still make `commit` idempotent by key. This package cannot protect the window between "backend committed" and "job record written" if the process dies exactly there; that is why the key is passed through.
- Kill switch OFF: new jobs are refused (`FEATURE_DISABLED`), but `commitAndPrint` still runs the transaction (printing never blocks business) and leaves a `SKIPPED` record.

## Duplicate paper

If the printer answers `TIMEOUT` or an unknown error, paper may already be out. The job is flagged `possibleDuplicate` and the next render prints "Duplicate copy" in the document's language. A clean refusal (`PAPER_OUT`, `PRINTER_OFFLINE`) does not.

## PHI and logs

Job metadata holds ids, codes and counters only (`documentRef` must be an opaque id, validated against `[A-Za-z0-9_.:-]{1,64}`). The document content snapshot lives in a separate field and is dropped when the job is DONE or CANCELLED. The logger only receives whitelisted, id-like fields (`safeFields`); thrown printer errors are reduced to a code and their messages are discarded.

## Entries

| Import | What |
|---|---|
| `@kiorly/printing` | job queue, templates, PDF writer, width rules, locale helpers. No Node built-ins. |
| `@kiorly/printing/web` | browser printer (blob URL, window, print dialog) |
| `@kiorly/printing/node` | zlib deflate and font-file loading for servers and workers |
| `@kiorly/printing/testing` | fake printer, counting transaction, memory logger, synthetic Arabic test font, fake QR |

## Ports you supply

- `PrinterPort.print({ jobId, document, copies, attempt, reprint })`: the OS or device. `jobId` is stable across attempts, pass it as a client request id where the device supports one.
- `PdfPorts`: `arabicFont` bytes (never bundled; the Clinic uses Noto Naskh Arabic, OFL), `deflate`, `qr` (a function returning `{ size, get(row, col) }`, the shape of `qrcode`'s `create(...).modules`).
- QR through the port: reuse the shared encoder, `qr: (text) => { const q = encodeQr(text); return { size: q.size, get: (r, c) => q.modules[r][c] }; }` with `encodeQr` from `@kiorly/barcode`. This package has no encoder of its own.
- `PrintJobStore` (default in-memory), `FlagPort`, `PrintLogger`.

## Paper and labels

`PAPER_PROFILES`: `thermal-58` (58 mm, 48 mm printable, 384 dots, 32/42 columns), `thermal-80` (80 mm, 72 mm printable, 576 dots, 48/64 columns), `a4`. `LABEL_SIZES`: 40x30, 50x30, 58x40, 80x50, 100x50 mm with a 2 mm margin. Sizes are nominal; fit on a given printer is UNVERIFIED.

## Languages and numerals

ar (RTL), en, fr, es. Digits stay Latin by default in every locale (money and identifiers); `numerals: "arab"` converts digits and separators for Arabic documents. Amounts are strings and are printed as given; `formatDecimalString` formats decimal strings without floating point. French and Spanish receipt wording is MACHINE_DRAFT pending native review (queued in the Clinic critical keys).

## Adopting (one product per PR, via mailbox REQUEST)

1. Add `"@kiorly/printing": "file:vendor/kiorly-printing-0.1.0.tgz"` and the tarball.
2. Replace the product copy (`bilingual-pdf.ts`, `pdf-latin.ts`, `print.ts`, `receipt-layout.ts`) with imports; keep the product's own template data mapping.
3. Wire `PrinterPort` (web: `createWebPrinter`; mobile: an `expo-print` adapter, later) and the flag.
4. Re-run the product's golden PDF hashes; the parity fixtures in this repo show the expected equality.

Not in 0.1.0: ESC/POS and ZPL byte generation, Bluetooth/network printer drivers, `expo-print` adapter (needs device evidence first), Code 128 rendering (barcode lives in `@kiorly/barcode`).
