/**
 * Capture modes and the clinical-integrity policy (contract level).
 * Founder P0 standard 24 Dec 2026. Canonical document: Clinic `_docs/document-capture/SDK_CONTRACT.md`.
 * Rule: a mode that is not a document mode refuses EVERY transformation with a hard error. There is no override flag.
 */
export const CAPTURE_MODES = [
  "DOCUMENT_SCAN",
  "PRESCRIPTION_SCAN",
  "ID_DOCUMENT",
  "INSURANCE_DOCUMENT",
  "FINANCIAL_DOCUMENT",
  "CONSENT_DOCUMENT",
  "HISTORICAL_RECORD",
  "CLINICAL_ORIGINAL",
  "AESTHETICS_ORIGINAL",
  "CALIBRATED_3D_CAPTURE",
  "DICOM_ORIGINAL",
  "GENERIC_FILE_IMPORT",
] as const;
export type CaptureMode = (typeof CAPTURE_MODES)[number];

/** Every operation the SDK may perform on image bytes. Anything that changes pixels or bytes is a transformation. */
export const TRANSFORM_OPERATIONS = [
  "CROP",
  "PERSPECTIVE_CORRECT",
  "ROTATE",
  "DEWARP",
  "ENHANCE_CONTRAST",
  "BINARISE",
  "DENOISE",
  "SHADOW_REMOVE",
  "RESIZE",
  "RECOMPRESS",
  "FORMAT_CONVERT",
  "PDF_ASSEMBLE",
  "METADATA_STRIP",
  "REDACT",
] as const;
export type TransformOperation = (typeof TRANSFORM_OPERATIONS)[number];

/** Operations that never change the captured bytes. Allowed in every mode. */
export const PASSIVE_OPERATIONS = ["READ", "HASH", "COPY_BYTES", "QUALITY_MEASURE", "UPLOAD"] as const;
export type PassiveOperation = (typeof PASSIVE_OPERATIONS)[number];
export type AnyOperation = TransformOperation | PassiveOperation;

export interface ModePolicy {
  readonly mode: CaptureMode;
  /** true only for paper-document modes. false means every transformation is a hard error. */
  readonly transformsAllowed: boolean;
  /** The platform document scanner (VisionKit, ML Kit, HMS) auto-crops and enhances, so only transformable modes may use it. */
  readonly nativeScannerAllowed: boolean;
  /** Plain camera capture with no scanner processing. */
  readonly rawCameraAllowed: boolean;
  readonly importFileAllowed: boolean;
  /** The original bytes are stored next to any derived copy (legal or historical records). */
  readonly retainOriginalAlongside: boolean;
  /** Capture itself belongs to another owner (private or specialist pipeline); the SDK only guards, imports bytes and refuses transformations. */
  readonly captureDelegatedToOwner: boolean;
}

const doc = (mode: CaptureMode, retainOriginalAlongside = false): ModePolicy => ({
  mode, transformsAllowed: true, nativeScannerAllowed: true, rawCameraAllowed: true, importFileAllowed: true, retainOriginalAlongside, captureDelegatedToOwner: false,
});
const original = (mode: CaptureMode, over: Partial<ModePolicy> = {}): ModePolicy => ({
  mode, transformsAllowed: false, nativeScannerAllowed: false, rawCameraAllowed: true, importFileAllowed: true, retainOriginalAlongside: false, captureDelegatedToOwner: false, ...over,
});

export const MODE_POLICIES: Readonly<Record<CaptureMode, ModePolicy>> = Object.freeze({
  DOCUMENT_SCAN: doc("DOCUMENT_SCAN"),
  PRESCRIPTION_SCAN: doc("PRESCRIPTION_SCAN"),
  ID_DOCUMENT: doc("ID_DOCUMENT"),
  INSURANCE_DOCUMENT: doc("INSURANCE_DOCUMENT"),
  FINANCIAL_DOCUMENT: doc("FINANCIAL_DOCUMENT"),
  CONSENT_DOCUMENT: doc("CONSENT_DOCUMENT", true),
  HISTORICAL_RECORD: doc("HISTORICAL_RECORD", true),
  CLINICAL_ORIGINAL: original("CLINICAL_ORIGINAL"),
  AESTHETICS_ORIGINAL: original("AESTHETICS_ORIGINAL", { rawCameraAllowed: false, captureDelegatedToOwner: true }),
  CALIBRATED_3D_CAPTURE: original("CALIBRATED_3D_CAPTURE", { rawCameraAllowed: false, importFileAllowed: false, captureDelegatedToOwner: true }),
  DICOM_ORIGINAL: original("DICOM_ORIGINAL", { rawCameraAllowed: false, captureDelegatedToOwner: true }),
  GENERIC_FILE_IMPORT: original("GENERIC_FILE_IMPORT", { rawCameraAllowed: false }),
});

export const isCaptureMode = (v: unknown): v is CaptureMode => typeof v === "string" && (CAPTURE_MODES as readonly string[]).includes(v);
export const isTransformOperation = (v: string): v is TransformOperation => (TRANSFORM_OPERATIONS as readonly string[]).includes(v);
