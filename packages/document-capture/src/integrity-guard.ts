import { CaptureError } from "./errors";
import { MODE_POLICIES, PASSIVE_OPERATIONS, type AnyOperation, type CaptureMode } from "./modes";
import { assertOperationAllowed } from "./policy";
import type { ProcessingMetadata } from "./types";

/**
 * Clinical-integrity guard (W359 / DC-11). Defence in depth behind `assertOperationAllowed`: it checks what actually HAPPENED to the bytes,
 * not only what was requested. A mode whose policy forbids transformations (CLINICAL_ORIGINAL, AESTHETICS_ORIGINAL, CALIBRATED_3D_CAPTURE,
 * DICOM_ORIGINAL, GENERIC_FILE_IMPORT) must end with bytes identical to the capture. Every failure is TRANSFORMATION_FORBIDDEN, never retryable,
 * and carries no content. Pure, no I/O, no dependencies.
 */

const transformsForbidden = (mode: CaptureMode): boolean => {
  const p = MODE_POLICIES[mode];
  if (!p) throw new CaptureError("INTERNAL"); // an unknown mode is never treated as a document
  return !p.transformsAllowed;
};

/** The processing record of an original must show no transformation, no compression profile and no size change. */
export function assertOriginalProcessingRecord(m: ProcessingMetadata): void {
  if (!transformsForbidden(m.mode)) return;
  if (m.transforms.length > 0) throw new CaptureError("TRANSFORMATION_FORBIDDEN");
  if (m.compressionProfile !== "NONE") throw new CaptureError("TRANSFORMATION_FORBIDDEN");
  if (m.byteSizeAfter !== m.byteSizeBefore) throw new CaptureError("TRANSFORMATION_FORBIDDEN");
}

/** Bytes after capture and processing must equal the bytes as captured (length and every byte). Document modes are not checked. */
export function assertBytesUnchanged(mode: CaptureMode, before: Uint8Array, after: Uint8Array): void {
  if (!transformsForbidden(mode)) return;
  if (before.length !== after.length) throw new CaptureError("TRANSFORMATION_FORBIDDEN");
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) throw new CaptureError("TRANSFORMATION_FORBIDDEN");
}

export interface PipelineStep { readonly op: AnyOperation; readonly apply: (bytes: Uint8Array) => Uint8Array }

/**
 * Runs steps over bytes. Each step first passes the policy gate (a transformation on an original throws BEFORE `apply` runs);
 * for an original, a step that claims to be passive but changes the bytes also throws. Returns the final bytes.
 */
export function runGuardedPipeline(mode: CaptureMode, input: Uint8Array, steps: readonly PipelineStep[]): Uint8Array {
  let bytes = input;
  for (const s of steps) {
    assertOperationAllowed(mode, s.op);
    const next = s.apply(bytes);
    if ((PASSIVE_OPERATIONS as readonly string[]).includes(s.op)) assertBytesUnchanged(mode, bytes, next);
    bytes = next;
  }
  assertBytesUnchanged(mode, input, bytes);
  return bytes;
}
