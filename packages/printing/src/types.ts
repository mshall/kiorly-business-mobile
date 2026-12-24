import type { NumeralSystem, PrintDirection, PrintLocale } from "./locale";
import type { PdfRenderer } from "./pdf/builder";
import type { LabelSizeId, PaperId } from "./thermal/profiles";

export type PaperSpec = PaperId | LabelSizeId;

/** What a template produces and a printer consumes. */
export type RenderedDocument =
  | { kind: "pdf"; bytes: Uint8Array; paper: PaperSpec; pages: number }
  | { kind: "text"; lines: string[]; columns: number; direction: PrintDirection; paper: PaperSpec };

export interface RenderContext {
  locale: PrintLocale;
  paper: PaperSpec;
  /** Instant the DOCUMENT was issued (ISO-8601), fixed at job creation: a retry prints the same time, never "now". */
  issuedAt: string;
  offsetMinutes: number;
  numerals: NumeralSystem;
  /** True when this render may be a second copy of paper that already came out (user reprint, or a retry after an ambiguous outcome). */
  reprint: boolean;
  attempt: number;
  pdf: PdfRenderer;
}

export interface PrintTemplate<D = unknown> {
  /** Stable id such as "thermal.payment-receipt". */
  readonly id: string;
  readonly version: number;
  readonly papers: readonly PaperSpec[];
  /** Closed validation: throws PrintError("INVALID_DATA") without echoing any value. */
  validate(data: unknown): D;
  render(data: D, ctx: RenderContext): RenderedDocument;
}
