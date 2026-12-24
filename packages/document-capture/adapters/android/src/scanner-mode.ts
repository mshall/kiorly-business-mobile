import { MODE_POLICIES, assertEntryAllowed, assertOperationAllowed, type CaptureMode, type TransformOperation } from "./contract";
import type { ScannerMode } from "./native";

const ORDER: Readonly<Record<ScannerMode, number>> = { BASE: 0, BASE_WITH_FILTER: 1, FULL: 2 };

/**
 * Default scanner mode per capture mode. The vendor describes FULL as shadow, stain and finger removal (official page); stain and shadow removal can
 * erase ink marks, stamps and light handwriting, so stamp or signature bearing documents (ID, prescription, insurance, consent, historical) use BASE
 * (edge detection, crop, perspective, rotation only). Plain paper documents use BASE_WITH_FILTER. FULL is never a default.
 * Modes that are not document modes have NO scanner mode: they never reach the scanner.
 */
export const DEFAULT_SCANNER_MODE: Readonly<Partial<Record<CaptureMode, ScannerMode>>> = {
  DOCUMENT_SCAN: "BASE_WITH_FILTER",
  FINANCIAL_DOCUMENT: "BASE_WITH_FILTER",
  PRESCRIPTION_SCAN: "BASE",
  ID_DOCUMENT: "BASE",
  INSURANCE_DOCUMENT: "BASE",
  CONSENT_DOCUMENT: "BASE",
  HISTORICAL_RECORD: "BASE",
};

/** Mode to use for a capture. An override may only be LESS invasive than the default, never more. Throws the contract error for non-document modes. */
export function scannerModeFor(mode: CaptureMode, override?: ScannerMode): ScannerMode {
  assertEntryAllowed(mode, "NATIVE_SCANNER");
  const def = DEFAULT_SCANNER_MODE[mode];
  if (!def) throw new Error("NO_SCANNER_MODE"); // unreachable for document modes: guarded by a test over MODE_POLICIES
  if (override && ORDER[override] < ORDER[def]) return override;
  return def;
}

/**
 * What the Google scanner does to a page in each of its modes, mapped to contract operations. Inferred from the vendor description (UNVERIFIED on
 * device, no pixel-level inspection was done): it is a declaration so metadata and the policy gate see the transformation, not a measurement.
 */
export function declaredTransforms(scannerMode: ScannerMode, pdf: boolean): TransformOperation[] {
  const ops: TransformOperation[] = ["CROP", "PERSPECTIVE_CORRECT", "ROTATE"];
  if (scannerMode !== "BASE") ops.push("ENHANCE_CONTRAST");
  if (scannerMode === "FULL") ops.push("SHADOW_REMOVE");
  if (pdf) ops.push("PDF_ASSEMBLE");
  return ops;
}

/** Defence in depth: every declared transform goes through the contract gate for the mode before the outcome is built. */
export function assertTransformsAllowed(mode: CaptureMode, ops: readonly TransformOperation[]): void {
  for (const op of ops) assertOperationAllowed(mode, op);
}

export const isDocumentMode = (mode: CaptureMode): boolean => MODE_POLICIES[mode].nativeScannerAllowed;
