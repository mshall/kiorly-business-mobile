import { contentHash } from "../hash";
import type { PrintDirection, PrintLocale } from "../locale";
import { directionOf } from "../locale";
import { toVisualOrder } from "../text/bidi";
import { LABELS } from "../templates/labels";
import { centerColumns, columnsOf, padEndColumns, padStartColumns, wrapColumns, type ThermalFont, thermalColumns } from "./columns";
import { thermalPaperOf, type PaperId } from "./profiles";

export interface ReceiptItem { name: string; qty: number; unitPrice: string; lineTotal: string }
export interface ReceiptDoc { title: string; lines: ReceiptItem[]; total: string; footer?: string }

export type ReceiptTextOptions = { locale?: PrintLocale; direction?: PrintDirection; font?: ThermalFont; totalLabel?: string };

function row(desc: string, amount: string, cols: number, rtl: boolean): string[] {
  const aw = columnsOf(amount), dw = Math.max(1, cols - aw - 1);
  return wrapColumns(desc, dw).map((part, i) => {
    const a = i === 0 ? amount : "";
    return rtl ? padEndColumns(a, aw) + " " + padStartColumns(part, dw) : padEndColumns(part, dw) + " " + padStartColumns(a, aw);
  });
}

/**
 * Fixed-width text receipt (58 mm = 32 columns, 80 mm = 48 columns at Font A). Pure and deterministic: the same document always gives the same lines, so a
 * reprint is byte-identical (check with contentHash). RTL documents right-align text and put the amount at the left edge; digits stay as written.
 * Consolidates Pharmacy `receipt-layout.ts` onto the shared column metric (marks take no cell, wide characters take two). The total label comes from the
 * label dictionary for the locale; pass `totalLabel: "TOTAL"` to keep Pharmacy's existing wording byte for byte.
 */
export function layoutReceiptText(doc: ReceiptDoc, paper: Extract<PaperId, "thermal-58" | "thermal-80">, opts: ReceiptTextOptions = {}): string[] {
  const locale = opts.locale ?? "en";
  const rtl = (opts.direction ?? directionOf(locale)) === "rtl";
  const cols = thermalColumns(thermalPaperOf(paper), opts.font ?? "A");
  const out: string[] = [];
  for (const t of wrapColumns(doc.title, cols)) out.push(centerColumns(t, cols));
  out.push("-".repeat(cols));
  for (const l of doc.lines) {
    out.push(...row(l.name, l.lineTotal, cols, rtl));
    out.push(...wrapColumns(`${l.qty} x ${l.unitPrice}`, cols).map((s) => (rtl ? padStartColumns(s, cols) : s)));
  }
  out.push("-".repeat(cols));
  out.push(...row(opts.totalLabel ?? LABELS.total[locale], doc.total, cols, rtl));
  if (doc.footer) { out.push(""); for (const f of wrapColumns(doc.footer, cols)) out.push(centerColumns(f, cols)); }
  return out;
}

/** For printers that take glyph strings: shape Arabic into presentation forms and put each line in visual order. Latin-only lines are returned unchanged. */
export function toVisualLines(lines: readonly string[], direction: PrintDirection): string[] {
  return lines.map((l) => (/[\u0600-\u06FF]/.test(l) ? toVisualOrder(l, direction) : l));
}

export { contentHash };
