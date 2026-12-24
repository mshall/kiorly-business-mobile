import { PrintError } from "../errors";
import type { PdfRow } from "../pdf/builder";
import { LABEL_MARGIN_MM, LABEL_SIZES, labelPageSpec, type LabelSizeId } from "../thermal/profiles";
import type { PrintTemplate } from "../types";
import { countPdfPages, duplicateRow, latinName, sectionDirection } from "./common";
import { obj, optStr, str } from "./validate";

export interface ShelfLabelData { title: string; subtitle?: string; /** Text encoded in the QR: an opaque product or specimen id, never a name. */ code: string }

const LABELS_SUPPORTED = Object.keys(LABEL_SIZES) as LabelSizeId[];

/** One label per document on die-cut stock: title, optional subtitle, QR of an opaque code. Content that does not fit one label fails (RENDER_FAILED) instead of printing a second label. */
export const shelfLabelTemplate: PrintTemplate<ShelfLabelData> = {
  id: "label.shelf",
  version: 1,
  papers: LABELS_SUPPORTED,
  validate(raw) {
    const o = obj(raw);
    const subtitle = optStr(o.subtitle, 80);
    return { title: str(o.title, 80, { min: 1 }), code: str(o.code, 120, { min: 1 }), ...(subtitle ? { subtitle } : {}) };
  },
  render(d, ctx) {
    if (!(LABELS_SUPPORTED as string[]).includes(ctx.paper)) throw new PrintError("UNSUPPORTED_PAPER");
    const spec = labelPageSpec(ctx.paper as LabelSizeId);
    const usableH = (spec.heightPt ?? 0) - 2 * spec.marginPt;
    const usableW = spec.widthPt - 2 * spec.marginPt;
    const textH = 8 * 1.55 + (d.subtitle ? 6 * 1.55 : 0) + (ctx.reprint ? 7 * 1.55 : 0);
    const side = Math.floor(Math.max(0, Math.min(usableH - textH - 6, usableW * 0.6)));
    if (side < 24) throw new PrintError("UNSUPPORTED_PAPER");
    const rows: PdfRow[] = [{ kind: "text", text: latinName(ctx.locale, d.title), bold: true, size: 8 }];
    if (d.subtitle) rows.push({ kind: "text", text: latinName(ctx.locale, d.subtitle), size: 6 });
    rows.push(...duplicateRow(ctx, 7), { kind: "qr", text: d.code, size: side });
    const bytes = ctx.pdf.build([{ direction: sectionDirection(ctx), rows }], { format: spec });
    if (countPdfPages(bytes) !== 1) throw new PrintError("RENDER_FAILED");
    return { kind: "pdf", bytes, paper: ctx.paper, pages: 1 };
  },
};
export const LABEL_MARGIN = LABEL_MARGIN_MM;
