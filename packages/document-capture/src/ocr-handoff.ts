/**
 * OCR readiness hand-off (DC-12, W402). TYPE AND PURE DECISION ONLY: there is no OCR, no image decoding and no network in this file.
 *
 * What it is for: after a capture session the app asks "may this upload be offered to the server-side document reading engine, and with which hints?".
 * The answer is a small record the app attaches to its upload request. Extraction itself stays on the server (W346 `DocumentEnginePort`, Provider Services
 * `document-intel`), behind its own flag and human review. This record carries no bytes, no text, no file name, no path and no identifier, only enums, a page
 * index, a mime type and language hints, so it is safe to log and to send.
 *
 * Rules enforced here (tests prove each):
 *  - only paper-document modes are eligible; clinical originals, Aesthetics, calibrated 3D, DICOM and generic imports never are (the policy already forbids
 *    transforming them; reading them for text would be a new use nobody approved);
 *  - extraction is not verification: the record always says authenticity, identity, credential status and approval are NOT assessed;
 *  - the engine's own supported types decide readability (HEIC is unsupported by the current engine); an unreadable page is reported, never converted here;
 *  - local quality hints never block (they are hints); a poor page is handed over with a retake suggestion;
 *  - a kill switch (`enabled`, default ON) turns the hand-off off without touching capture;
 *  - output is built field by field from an allowlist; unknown input fields cannot ride along.
 */
import type { CaptureMode } from "./modes";
import type { QualityState } from "./quality";
import type { CaptureLocale, PageMime } from "./types";

export const OCR_HANDOFF_VERSION = 1 as const;
export const OCR_LANGUAGES: readonly CaptureLocale[] = ["ar", "en", "fr", "es"];
export type OcrLanguage = CaptureLocale;

/** Paper-document modes. Equality with the policy's transformable, non-delegated modes is tested, so a new mode must be classified on purpose. */
export const OCR_ELIGIBLE_MODES: readonly CaptureMode[] = [
  "DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD",
];

/**
 * Conservative default when the caller does not know the engine: JPEG and PNG. W346 records that HEIC is unsupported by the Tesseract engine; the caller should
 * pass the real `engine.info.mimeTypes` from the server instead. UNVERIFIED against a running engine from this package.
 */
export const DEFAULT_ENGINE_MIME_TYPES: readonly string[] = ["image/jpeg", "image/png"];

/** Hard bound on the record size. */
export const MAX_OCR_PAGES = 100;

export type OcrIneligibleReason = "KILL_SWITCH_OFF" | "MODE_NOT_OCR_ELIGIBLE" | "NO_PAGES" | "PAGE_LIMIT_EXCEEDED" | "NO_READABLE_PAGE";
export type OcrPageReadiness = "READY" | "READY_CHECK_QUALITY" | "RETAKE_SUGGESTED" | "TYPE_NOT_READABLE";
export type OcrHintKey = (typeof OCR_STRING_KEYS)[number];

export interface OcrHandoffPageInput { readonly mime: PageMime; /** the local quality hint of the session, when measured */ readonly quality?: QualityState }
export interface OcrHandoffInput {
  readonly mode: CaptureMode;
  readonly pages: readonly OcrHandoffPageInput[];
  /** the engine's supported types as the server reports them */
  readonly engineMimeTypes?: readonly string[];
  /** hints only (for example the UI locale); the engine still detects the script itself */
  readonly languageHints?: readonly string[];
  /** kill switch, default ON */
  readonly enabled?: boolean;
}
export interface OcrHandoffPage { readonly index: number; readonly mime: PageMime; readonly readiness: OcrPageReadiness }
export interface OcrHandoff {
  readonly version: typeof OCR_HANDOFF_VERSION;
  readonly decision: "ELIGIBLE" | "NOT_ELIGIBLE";
  readonly reasons: readonly OcrIneligibleReason[];
  readonly pages: readonly OcrHandoffPage[];
  readonly readablePageIndexes: readonly number[];
  readonly languages: readonly OcrLanguage[];
  readonly hints: readonly OcrHintKey[];
  readonly scope: "EXTRACTION_ONLY";
  readonly notAssessed: readonly ["AUTHENTICITY", "IDENTITY", "CREDENTIAL_STATUS", "APPROVAL"];
  readonly ocrPerformedBySdk: false;
  readonly extractionRunsOn: "SERVER";
  readonly bytesIncluded: false;
}

const NOT_ASSESSED = ["AUTHENTICITY", "IDENTITY", "CREDENTIAL_STATUS", "APPROVAL"] as const;

function record(decision: OcrHandoff["decision"], reasons: OcrIneligibleReason[], pages: OcrHandoffPage[], readable: number[], languages: OcrLanguage[], hints: OcrHintKey[]): OcrHandoff {
  return { version: OCR_HANDOFF_VERSION, decision, reasons, pages, readablePageIndexes: readable, languages, hints, scope: "EXTRACTION_ONLY", notAssessed: NOT_ASSESSED, ocrPerformedBySdk: false, extractionRunsOn: "SERVER", bytesIncluded: false };
}

function languagesFrom(hints: readonly string[] | undefined): OcrLanguage[] {
  const picked = (hints ?? []).filter((h): h is OcrLanguage => (OCR_LANGUAGES as readonly string[]).includes(h));
  const uniq = [...new Set(picked)];
  return uniq.length > 0 ? uniq : [...OCR_LANGUAGES];
}

export function buildOcrHandoff(input: OcrHandoffInput): OcrHandoff {
  const languages = languagesFrom(input.languageHints);
  if (input.enabled === false) return record("NOT_ELIGIBLE", ["KILL_SWITCH_OFF"], [], [], languages, ["ocr.disabled"]);
  if (!OCR_ELIGIBLE_MODES.includes(input.mode)) return record("NOT_ELIGIBLE", ["MODE_NOT_OCR_ELIGIBLE"], [], [], languages, ["ocr.notEligible"]);
  if (input.pages.length === 0) return record("NOT_ELIGIBLE", ["NO_PAGES"], [], [], languages, []);
  if (input.pages.length > MAX_OCR_PAGES) return record("NOT_ELIGIBLE", ["PAGE_LIMIT_EXCEEDED"], [], [], languages, []);

  const engine = new Set((input.engineMimeTypes ?? DEFAULT_ENGINE_MIME_TYPES).map((m) => m.toLowerCase()));
  const pages: OcrHandoffPage[] = [];
  const readable: number[] = [];
  let unreadable = false;
  let retake = false;
  input.pages.forEach((p, index) => {
    let readiness: OcrPageReadiness;
    if (!engine.has(p.mime)) { readiness = "TYPE_NOT_READABLE"; unreadable = true; }
    else {
      readable.push(index);
      if (p.quality === "UNACCEPTABLE") { readiness = "RETAKE_SUGGESTED"; retake = true; }
      else if (p.quality === "WARNING") { readiness = "READY_CHECK_QUALITY"; retake = true; }
      else readiness = "READY";
    }
    pages.push({ index, mime: p.mime, readiness });
  });

  const hints: OcrHintKey[] = [];
  if (unreadable) hints.push("ocr.replaceUnreadableType");
  if (retake) hints.push("ocr.retakeImproves");
  if (readable.length === 0) return record("NOT_ELIGIBLE", ["NO_READABLE_PAGE"], pages, [], languages, hints);
  hints.push("ocr.notVerification", "ocr.humanReviewNeeded");
  return record("ELIGIBLE", [], pages, readable, languages, hints);
}

// ───────────────────────── strings (ar, en, fr, es) ─────────────────────────
// Wording tells the person what happens next. It never says a document is genuine, valid or correct. fr and es are machine drafts until a human review (DC-13).
export const OCR_STRING_KEYS = ["ocr.replaceUnreadableType", "ocr.retakeImproves", "ocr.notEligible", "ocr.disabled", "ocr.notVerification", "ocr.humanReviewNeeded"] as const;
export const MACHINE_DRAFT_OCR_LOCALES: readonly CaptureLocale[] = ["fr", "es"];

export const OCR_STRINGS: Readonly<Record<CaptureLocale, Readonly<Record<OcrHintKey, string>>>> = {
  en: {
    "ocr.replaceUnreadableType": "This file type cannot be read automatically. Use a photo of the page instead.",
    "ocr.retakeImproves": "A clearer photo helps the text to be read automatically.",
    "ocr.notEligible": "Automatic reading is not used for this kind of file.",
    "ocr.disabled": "Automatic reading is turned off.",
    "ocr.notVerification": "Automatic reading only copies the text. It does not check whether a document is genuine.",
    "ocr.humanReviewNeeded": "A person reviews the result before it is used.",
  },
  ar: {
    "ocr.replaceUnreadableType": "لا يمكن قراءة هذا النوع من الملفات تلقائيًا. استخدم صورة للصفحة بدلًا منه.",
    "ocr.retakeImproves": "الصورة الأوضح تساعد على قراءة النص تلقائيًا.",
    "ocr.notEligible": "لا تُستخدم القراءة التلقائية لهذا النوع من الملفات.",
    "ocr.disabled": "القراءة التلقائية متوقفة.",
    "ocr.notVerification": "القراءة التلقائية تنسخ النص فقط ولا تتحقق من أصالة المستند.",
    "ocr.humanReviewNeeded": "يراجع شخص النتيجة قبل استخدامها.",
  },
  fr: {
    "ocr.replaceUnreadableType": "Ce type de fichier ne peut pas être lu automatiquement. Utilisez plutôt une photo de la page.",
    "ocr.retakeImproves": "Une photo plus nette aide à lire le texte automatiquement.",
    "ocr.notEligible": "La lecture automatique n'est pas utilisée pour ce type de fichier.",
    "ocr.disabled": "La lecture automatique est désactivée.",
    "ocr.notVerification": "La lecture automatique ne fait que copier le texte. Elle ne vérifie pas l'authenticité du document.",
    "ocr.humanReviewNeeded": "Une personne relit le résultat avant son utilisation.",
  },
  es: {
    "ocr.replaceUnreadableType": "Este tipo de archivo no se puede leer automáticamente. Usa una foto de la página.",
    "ocr.retakeImproves": "Una foto más nítida ayuda a leer el texto automáticamente.",
    "ocr.notEligible": "La lectura automática no se usa para este tipo de archivo.",
    "ocr.disabled": "La lectura automática está desactivada.",
    "ocr.notVerification": "La lectura automática solo copia el texto. No comprueba la autenticidad del documento.",
    "ocr.humanReviewNeeded": "Una persona revisa el resultado antes de usarlo.",
  },
};
