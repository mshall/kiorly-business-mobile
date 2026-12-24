import {
  CAPTURE_MODES, MODE_POLICIES, TRANSFORM_OPERATIONS, PASSIVE_OPERATIONS, assertOperationAllowed, assertEntryAllowed, CaptureError, type CaptureMode,
} from "../../../packages/document-capture/src";

const DOCUMENT_MODES: CaptureMode[] = ["DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD"];
const ORIGINAL_MODES = CAPTURE_MODES.filter((m) => !DOCUMENT_MODES.includes(m));

describe("document capture: clinical-integrity contract", () => {
  it("lists exactly the twelve founder modes", () => { expect([...CAPTURE_MODES].sort()).toEqual([...DOCUMENT_MODES, "CLINICAL_ORIGINAL", "AESTHETICS_ORIGINAL", "CALIBRATED_3D_CAPTURE", "DICOM_ORIGINAL", "GENERIC_FILE_IMPORT"].sort()); });

  describe.each(ORIGINAL_MODES)("%s", (mode) => {
    it.each([...TRANSFORM_OPERATIONS])("hard error on %s", (op) => {
      expect(() => assertOperationAllowed(mode, op)).toThrow(CaptureError);
      try { assertOperationAllowed(mode, op); } catch (e) { expect((e as CaptureError).code).toBe("TRANSFORMATION_FORBIDDEN"); expect((e as CaptureError).retryable).toBe(false); }
    });
    it.each([...PASSIVE_OPERATIONS])("allows passive %s", (op) => { expect(() => assertOperationAllowed(mode, op)).not.toThrow(); });
    it("never allows the native scanner", () => { expect(() => assertEntryAllowed(mode, "NATIVE_SCANNER")).toThrow(CaptureError); });
    it("policy says no transformation", () => { expect(MODE_POLICIES[mode].transformsAllowed).toBe(false); expect(MODE_POLICIES[mode].nativeScannerAllowed).toBe(false); });
  });

  describe.each(DOCUMENT_MODES)("%s", (mode) => {
    it.each([...TRANSFORM_OPERATIONS])("allows %s", (op) => { expect(() => assertOperationAllowed(mode, op)).not.toThrow(); });
    it("allows the native scanner", () => { expect(() => assertEntryAllowed(mode, "NATIVE_SCANNER")).not.toThrow(); });
  });

  it("refuses an operation it does not know instead of treating it as passive", () => {
    expect(() => assertOperationAllowed("DOCUMENT_SCAN", "SHARPEN" as never)).toThrow(CaptureError);
    expect(() => assertOperationAllowed("CLINICAL_ORIGINAL", "SHARPEN" as never)).toThrow(CaptureError);
  });

  it("delegated modes only accept imported bytes", () => {
    for (const m of ["AESTHETICS_ORIGINAL", "CALIBRATED_3D_CAPTURE", "DICOM_ORIGINAL"] as const) {
      expect(() => assertEntryAllowed(m, "RAW_CAMERA")).toThrow(CaptureError);
      expect(() => assertEntryAllowed(m, "NATIVE_SCANNER")).toThrow(CaptureError);
    }
    expect(() => assertEntryAllowed("DICOM_ORIGINAL", "IMPORT")).not.toThrow();
    expect(() => assertEntryAllowed("CALIBRATED_3D_CAPTURE", "IMPORT")).toThrow(CaptureError);
  });

  it("clinical original keeps raw camera without scanner processing", () => {
    expect(() => assertEntryAllowed("CLINICAL_ORIGINAL", "RAW_CAMERA")).not.toThrow();
  });
});
