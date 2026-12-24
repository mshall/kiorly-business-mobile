import { PrintError } from "../errors";
import { bytesToLatin1 } from "../bytes";
import { directionOf, formatDateTime, localizeDigits, type PrintLocale } from "../locale";
import { isInvisibleFormatControl, isolateRtl } from "../text/latin";
import type { PdfSection } from "../pdf/builder";
import type { RenderContext, RenderedDocument } from "../types";
import { LABELS } from "./labels";

const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
/** Arabic text inside a French or Spanish line is isolated so its neighbours keep their order. */
export const latinName = (lang: PrintLocale, text: string): string => (lang !== "ar" && lang !== "en" && ARABIC_SCRIPT.test(text) ? isolateRtl(text) : text);

/** Digits as the document's numeral policy wants them (identifiers and amounts only: names are never converted). */
export const digits = (ctx: Pick<RenderContext, "numerals">, text: string): string => localizeDigits(text, ctx.numerals);

export function issuedLine(ctx: RenderContext): string {
  const t = formatDateTime(ctx.issuedAt, { offsetMinutes: ctx.offsetMinutes, numerals: ctx.numerals });
  if (!t) throw new PrintError("INVALID_DATA");
  return t;
}

export function duplicateRow(ctx: RenderContext, size = 9) {
  return ctx.reprint ? [{ kind: "text" as const, text: LABELS.duplicate[ctx.locale], bold: true, size }] : [];
}

export const sectionDirection = (ctx: RenderContext) => directionOf(ctx.locale);

/** Number of pages in a PDF produced by this package. */
export function countPdfPages(pdf: Uint8Array): number {
  return (bytesToLatin1(pdf).match(/\/Type \/Page /g) ?? []).length;
}

export function pdfDocument(ctx: RenderContext, sections: PdfSection[], format: Parameters<RenderContext["pdf"]["build"]>[1]): RenderedDocument {
  const bytes = ctx.pdf.build(sections, format);
  return { kind: "pdf", bytes, paper: ctx.paper, pages: countPdfPages(bytes) };
}
export { isInvisibleFormatControl };
