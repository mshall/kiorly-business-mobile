export const PRINTING_VERSION = "0.1.1";

export { PrintError, PRINT_ERROR_CODES, AMBIGUOUS_OUTCOME_CODES, classifyError, isPrintError, type PrintErrorCode } from "./errors";
export { sha256Hex, contentHash } from "./hash";
export {
  PRINT_LOCALES, normalizeLocale, directionOf, defaultNumerals, localizeDigits, formatDecimalString, formatDateTime,
  type PrintLocale, type PrintDirection, type NumeralSystem,
} from "./locale";
export type { PaperSpec, RenderedDocument, RenderContext, PrintTemplate } from "./types";

export {
  createPdfRenderer, measureLatinText, mmToPt, pdfMediaBoxWidth, PDF_PAGE_SPECS,
  type PdfRenderer, type PdfPorts, type PdfRow, type PdfSection, type PdfDirection, type PdfPageFormat, type PdfPageSpec, type QrMatrixPort, type BuildPdfOptions,
} from "./pdf/builder";
export { shapeArabic, toVisualOrder, isDigitCp } from "./text/bidi";
export { isolateLtr, isolateRtl, unsupportedLatinCodePoints, isWinAnsiEncodable } from "./text/latin";

export {
  THERMAL_COLUMNS, thermalColumns, columnsOf, fitsColumns, wrapColumns, padEndColumns, padStartColumns, centerColumns, twoColumnLines, expansionBudget,
  type ThermalPaper, type ThermalFont,
} from "./thermal/columns";
export {
  PAPER_IDS, PAPER_PROFILES, paperProfile, thermalPaperOf, LABEL_SIZES, LABEL_MARGIN_MM, labelPageSpec, THERMAL_PRINTER_PROFILES, listThermalPrinterProfiles, resolveThermalProfile,
  type PaperId, type PaperProfile, type LabelSizeId, type ThermalPrinterProfileId,
} from "./thermal/profiles";
export { layoutReceiptText, toVisualLines, type ReceiptDoc, type ReceiptItem, type ReceiptTextOptions } from "./thermal/receipt-text";

export {
  createTemplateRegistry, createDefaultTemplates, queueTicketTemplate, paymentReceiptTemplate, shelfLabelTemplate, LABELS,
  type TemplateRegistry, type QueueTicketData, type PaymentReceiptData, type ShelfLabelData,
} from "./templates";
export { countPdfPages, latinName } from "./templates/common";

export { deriveJobId, suggestIdempotencyKey, isValidDocumentRef, isValidIdempotencyKey } from "./job/id";
export { createMemoryStore } from "./job/store";
export { safeFields } from "./job/safe-log";
export { createPrintQueue, type PrintQueue, type PrintQueueDeps, type SubmitSpec, type CommitSpec, type CommitAndPrintResult } from "./job/queue";
export {
  KUXF_PRINTING_FLAG, PRINT_JOB_STATES,
  type PrintJobMeta, type PrintJobState, type PrintJobStore, type StoredPrintJob, type PrintJobPayload, type PrinterPort, type PrintRequest, type FlagPort, type PrintLogger, type LogValue,
  type TransactionPort, type TransactionResult,
} from "./job/types";
