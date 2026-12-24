import { PrintError } from "../errors";
import type { PdfRow } from "../pdf/builder";
import { PAPER_PROFILES } from "../thermal/profiles";
import type { PrintTemplate } from "../types";
import { digits, duplicateRow, issuedLine, latinName, pdfDocument, sectionDirection } from "./common";
import { LABELS } from "./labels";
import { arr, int, obj, optStr, str } from "./validate";

export interface QueueTicketData { clinicNameEn: string; clinicNameAr: string; ticketNumber: number; patientName?: string }
export interface PaymentReceiptData {
  clinicNameEn: string; clinicNameAr: string; receiptNumber: string; patientName: string;
  lines: { label: string; amount: string }[]; total: string; currency: string; method?: string;
}

const THERMAL_PAPERS = ["thermal-58", "thermal-80"] as const;

function thermalFormat(paper: string) {
  const p = (PAPER_PROFILES as Record<string, (typeof PAPER_PROFILES)[keyof typeof PAPER_PROFILES] | undefined>)[paper];
  if (!p || p.kind !== "thermal") throw new PrintError("UNSUPPORTED_PAPER");
  return { format: p.pdfFormat };
}

/** Queue ticket, from Clinic `buildThermalQueueTicketPdf`: same rows and sizes; the date line comes from the job's issuedAt, not the clock. */
export const queueTicketTemplate: PrintTemplate<QueueTicketData> = {
  id: "thermal.queue-ticket",
  version: 1,
  papers: THERMAL_PAPERS,
  validate(raw) {
    const o = obj(raw);
    const patientName = optStr(o.patientName);
    return { clinicNameEn: str(o.clinicNameEn, 120), clinicNameAr: str(o.clinicNameAr ?? "", 120), ticketNumber: int(o.ticketNumber, 0, 99999), ...(patientName ? { patientName } : {}) };
  },
  render(d, ctx) {
    const lang = ctx.locale;
    const ar = lang === "ar";
    const rows: PdfRow[] = [
      { kind: "text", text: ar ? d.clinicNameAr || d.clinicNameEn : d.clinicNameEn, bold: true, size: 12 },
      ...duplicateRow(ctx),
      { kind: "gap", height: 6 },
      { kind: "text", text: LABELS.queueTicket[lang], size: 9 },
      { kind: "text", text: `#${digits(ctx, String(d.ticketNumber))}`, bold: true, size: 28 },
      { kind: "gap", height: 4 },
    ];
    if (d.patientName) rows.push({ kind: "text", text: latinName(lang, d.patientName), size: 10 });
    rows.push({ kind: "rule" }, { kind: "text", text: issuedLine(ctx), size: 8 });
    return pdfDocument(ctx, [{ direction: sectionDirection(ctx), rows }], thermalFormat(ctx.paper));
  },
};

/** Payment receipt, from Clinic `buildThermalPaymentReceiptPdf`. Amounts arrive as strings and are printed as given (digits converted only when the numeral policy says so). */
export const paymentReceiptTemplate: PrintTemplate<PaymentReceiptData> = {
  id: "thermal.payment-receipt",
  version: 1,
  papers: THERMAL_PAPERS,
  validate(raw) {
    const o = obj(raw);
    const method = optStr(o.method, 60);
    return {
      clinicNameEn: str(o.clinicNameEn, 120), clinicNameAr: str(o.clinicNameAr ?? "", 120), receiptNumber: str(o.receiptNumber, 60, { min: 1 }), patientName: str(o.patientName, 120),
      lines: arr(o.lines, 60).map((l) => { const x = obj(l); return { label: str(x.label, 120), amount: str(x.amount, 40) }; }),
      total: str(o.total, 40, { min: 1 }), currency: str(o.currency, 8, { min: 1 }), ...(method ? { method } : {}),
    };
  },
  render(d, ctx) {
    const lang = ctx.locale;
    const ar = lang === "ar";
    const rows: PdfRow[] = [
      { kind: "text", text: ar ? d.clinicNameAr || d.clinicNameEn : d.clinicNameEn, bold: true, size: 11 },
      { kind: "text", text: LABELS.paymentReceipt[lang], size: 9 },
      ...duplicateRow(ctx),
      { kind: "text", text: digits(ctx, d.receiptNumber), size: 8 },
      { kind: "rule" },
      { kind: "text", text: latinName(lang, d.patientName), size: 10 },
      { kind: "gap", height: 4 },
    ];
    for (const line of d.lines) rows.push({ kind: "pair", label: line.label, value: digits(ctx, line.amount), size: 9 });
    rows.push({ kind: "rule" }, { kind: "pair", label: LABELS.total[lang], value: `${digits(ctx, d.total)} ${d.currency}`, bold: true, size: 11 });
    if (d.method) rows.push({ kind: "text", text: `${LABELS.method[lang]}: ${d.method}`, size: 8 });
    rows.push({ kind: "gap", height: 6 }, { kind: "text", text: issuedLine(ctx), size: 8 });
    return pdfDocument(ctx, [{ direction: sectionDirection(ctx), rows }], thermalFormat(ctx.paper));
  },
};
