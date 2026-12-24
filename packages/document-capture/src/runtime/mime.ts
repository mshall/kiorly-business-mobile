import type { CaptureMode } from "../modes";
import type { PageMime } from "../types";

const IMAGES: readonly PageMime[] = ["image/jpeg", "image/png", "image/heic", "image/webp"];
const DOCS: readonly PageMime[] = [...IMAGES, "application/pdf"];
const ANY: readonly PageMime[] = [...DOCS, "application/dicom", "application/octet-stream"];

/** File types a mode accepts. A client hint only: the server type sniff is the authority. */
export const ALLOWED_MIME_BY_MODE: Readonly<Record<CaptureMode, readonly PageMime[]>> = {
  DOCUMENT_SCAN: DOCS, PRESCRIPTION_SCAN: DOCS, ID_DOCUMENT: DOCS, INSURANCE_DOCUMENT: DOCS, FINANCIAL_DOCUMENT: DOCS, CONSENT_DOCUMENT: DOCS, HISTORICAL_RECORD: DOCS,
  CLINICAL_ORIGINAL: IMAGES,
  AESTHETICS_ORIGINAL: IMAGES,
  CALIBRATED_3D_CAPTURE: [],
  DICOM_ORIGINAL: ["application/dicom", "application/octet-stream"],
  GENERIC_FILE_IMPORT: ANY,
};

/** Maps a reported browser or OS type to the SDK's closed set. Anything unknown becomes octet-stream, which only DICOM and generic import accept. */
export function normaliseMime(raw: string | undefined): PageMime {
  const t = (raw ?? "").toLowerCase().split(";")[0].trim();
  if (t === "image/jpg" || t === "image/pjpeg") return "image/jpeg";
  if (t === "image/heif") return "image/heic";
  return (ANY as readonly string[]).includes(t) ? (t as PageMime) : "application/octet-stream";
}

export const isMimeAllowed = (mode: CaptureMode, mime: PageMime): boolean => ALLOWED_MIME_BY_MODE[mode].includes(mime);

export const MIME_EXTENSION: Readonly<Record<PageMime, string>> = {
  "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/webp": "webp", "application/pdf": "pdf", "application/dicom": "dcm", "application/octet-stream": "bin",
};

/** Value for an `accept` attribute (web) or a picker filter. */
export function acceptForMode(mode: CaptureMode): string {
  const m = ALLOWED_MIME_BY_MODE[mode];
  if (mode === "DICOM_ORIGINAL") return ".dcm,application/dicom";
  if (mode === "GENERIC_FILE_IMPORT") return "";
  return m.join(",");
}
