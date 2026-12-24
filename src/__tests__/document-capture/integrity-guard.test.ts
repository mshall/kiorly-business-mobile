import {
  CAPTURE_MODES, MODE_POLICIES, PASSIVE_OPERATIONS, TRANSFORM_OPERATIONS, CaptureError, sanitiseProcessingMetadata, type CaptureMode, type ProcessingMetadata,
} from "../../../packages/document-capture/src";
import { assertBytesUnchanged, assertOriginalProcessingRecord, runGuardedPipeline } from "../../../packages/document-capture/src/integrity-guard";

// Synthetic bytes only: a tiny JPEG-looking buffer with a fake EXIF and GPS-style marker.
const ORIGINAL = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, ...Buffer.from("Exif\0\0GPSLatitude=synthetic"), 0xff, 0xd9]);
const ORIGINAL_MODES = CAPTURE_MODES.filter((m) => !MODE_POLICIES[m].transformsAllowed);
const DOCUMENT_MODES = CAPTURE_MODES.filter((m) => MODE_POLICIES[m].transformsAllowed);
const CLINICAL_FOUR: CaptureMode[] = ["CLINICAL_ORIGINAL", "AESTHETICS_ORIGINAL", "CALIBRATED_3D_CAPTURE", "DICOM_ORIGINAL"];

const meta = (over: Partial<ProcessingMetadata> = {}): ProcessingMetadata => ({
  sdkVersion: "0.1.0", adapterId: "android-mlkit", mode: "CLINICAL_ORIGINAL", pageCount: 1, transforms: [], originalRetained: false,
  byteSizeBefore: 1000, byteSizeAfter: 1000, compressionProfile: "NONE", durationMs: 5, onDevice: true, ...over,
});
const forbidden = (f: () => unknown) => {
  expect(f).toThrow(CaptureError);
  try { f(); } catch (e) { expect((e as CaptureError).code).toBe("TRANSFORMATION_FORBIDDEN"); expect((e as CaptureError).retryable).toBe(false); }
};

describe("clinical-integrity guard: the four protected original classes are covered by the policy", () => {
  it("CLINICAL_ORIGINAL, AESTHETICS_ORIGINAL, CALIBRATED_3D_CAPTURE and DICOM_ORIGINAL all refuse transformations", () => {
    for (const m of CLINICAL_FOUR) expect(ORIGINAL_MODES).toContain(m);
  });
});

describe.each(CLINICAL_FOUR)("%s: any document-scan transformation is a hard error", (mode) => {
  it.each([...TRANSFORM_OPERATIONS])("%s throws before the step runs and the bytes are never touched", (op) => {
    const apply = jest.fn((b: Uint8Array) => Uint8Array.from(b));
    forbidden(() => runGuardedPipeline(mode, ORIGINAL, [{ op, apply }]));
    expect(apply).not.toHaveBeenCalled();
  });
  it("perspective correction, enhancement, lossy recompression and metadata strip are each refused (the four named in the standard)", () => {
    for (const op of ["PERSPECTIVE_CORRECT", "ENHANCE_CONTRAST", "RECOMPRESS", "METADATA_STRIP"] as const) {
      forbidden(() => runGuardedPipeline(mode, ORIGINAL, [{ op, apply: (b) => b }]));
    }
  });
  it("passive steps (read, hash, copy, measure quality, upload) keep the bytes identical and pass", () => {
    const steps = PASSIVE_OPERATIONS.map((op) => ({ op, apply: (b: Uint8Array) => b }));
    expect(Array.from(runGuardedPipeline(mode, ORIGINAL, steps))).toEqual(Array.from(ORIGINAL));
    expect(Array.from(runGuardedPipeline(mode, ORIGINAL, [{ op: "COPY_BYTES", apply: (b) => Uint8Array.from(b) }]))).toEqual(Array.from(ORIGINAL));
  });
  it("a step that is labelled passive but changes one byte is caught (a lossy re-encode hidden behind COPY_BYTES)", () => {
    const sneaky = (b: Uint8Array) => { const c = Uint8Array.from(b); c[c.length - 3] ^= 1; return c; };
    forbidden(() => runGuardedPipeline(mode, ORIGINAL, [{ op: "COPY_BYTES", apply: sneaky }]));
    forbidden(() => runGuardedPipeline(mode, ORIGINAL, [{ op: "HASH", apply: (b) => b.subarray(0, b.length - 1) }]));
    forbidden(() => runGuardedPipeline(mode, ORIGINAL, [{ op: "UPLOAD", apply: (b) => Uint8Array.from([...b, 0]) }]));
  });
  it("an unknown operation is refused, not assumed passive", () => {
    const apply = jest.fn((b: Uint8Array) => b);
    expect(() => runGuardedPipeline(mode, ORIGINAL, [{ op: "SHARPEN" as never, apply }])).toThrow(CaptureError); // INTERNAL: refused by the policy gate
    expect(apply).not.toHaveBeenCalled();
  });
  it("assertBytesUnchanged: equal passes; one flipped byte, shorter or longer fails", () => {
    expect(() => assertBytesUnchanged(mode, ORIGINAL, Uint8Array.from(ORIGINAL))).not.toThrow();
    const flipped = Uint8Array.from(ORIGINAL); flipped[5] ^= 0xff;
    forbidden(() => assertBytesUnchanged(mode, ORIGINAL, flipped));
    forbidden(() => assertBytesUnchanged(mode, ORIGINAL, ORIGINAL.subarray(1)));
    forbidden(() => assertBytesUnchanged(mode, ORIGINAL, Uint8Array.from([...ORIGINAL, 1])));
  });
  it("processing record: any transform, any compression profile or any size change is refused", () => {
    expect(() => assertOriginalProcessingRecord(meta({ mode }))).not.toThrow();
    forbidden(() => assertOriginalProcessingRecord(meta({ mode, transforms: [{ op: "METADATA_STRIP", by: "SDK_OPTIMISER" }] })));
    forbidden(() => assertOriginalProcessingRecord(meta({ mode, transforms: [{ op: "PERSPECTIVE_CORRECT", by: "NATIVE_SCANNER" }] })));
    forbidden(() => assertOriginalProcessingRecord(meta({ mode, compressionProfile: "DOCUMENT_STANDARD" })));
    forbidden(() => assertOriginalProcessingRecord(meta({ mode, byteSizeAfter: 600 })));
  });
  it("sanitising the metadata for upload does not hide a transformation from the guard", () => {
    const dirty = meta({ mode, transforms: [{ op: "RECOMPRESS", by: "SDK_OPTIMISER" }], byteSizeAfter: 400 });
    forbidden(() => assertOriginalProcessingRecord(sanitiseProcessingMetadata(dirty)));
  });
});

describe("every non-document mode (including generic import) is guarded; document modes are not", () => {
  it.each(ORIGINAL_MODES)("%s refuses a crop", (mode) => forbidden(() => runGuardedPipeline(mode, ORIGINAL, [{ op: "CROP", apply: (b) => b }])));
  it.each(DOCUMENT_MODES)("%s may crop, enhance, recompress and strip metadata", (mode) => {
    const steps = TRANSFORM_OPERATIONS.map((op) => ({ op, apply: (b: Uint8Array) => b.subarray(0, Math.max(1, b.length - 1)) }));
    expect(() => runGuardedPipeline(mode, ORIGINAL, steps)).not.toThrow();
    expect(() => assertOriginalProcessingRecord(meta({ mode, transforms: [{ op: "ENHANCE_CONTRAST", by: "NATIVE_SCANNER" }], compressionProfile: "DOCUMENT_SMALL", byteSizeAfter: 300 }))).not.toThrow();
  });
  it("an unknown mode fails closed", () => {
    expect(() => assertBytesUnchanged("MADE_UP" as never, ORIGINAL, ORIGINAL)).toThrow(CaptureError);
    expect(() => assertOriginalProcessingRecord(meta({ mode: "MADE_UP" as never }))).toThrow(CaptureError);
  });
});
