import { CaptureError } from "./errors";
import { MODE_POLICIES, PASSIVE_OPERATIONS, isTransformOperation, type AnyOperation, type CaptureMode } from "./modes";

/**
 * The one gate every SDK code path (core, adapters, optimiser, PDF builder) calls before it touches bytes.
 * Non-document modes: any transformation throws TRANSFORMATION_FORBIDDEN. No flag, option or environment variable relaxes this.
 */
export function assertOperationAllowed(mode: CaptureMode, op: AnyOperation): void {
  const policy = MODE_POLICIES[mode];
  if (!policy) throw new CaptureError("INTERNAL");
  if ((PASSIVE_OPERATIONS as readonly string[]).includes(op)) return;
  if (!isTransformOperation(op)) throw new CaptureError("INTERNAL"); // unknown operations are refused, never assumed passive
  if (!policy.transformsAllowed) throw new CaptureError("TRANSFORMATION_FORBIDDEN");
}

export type EntryPath = "NATIVE_SCANNER" | "RAW_CAMERA" | "IMPORT";

/** Which way of getting bytes into the SDK a mode permits. */
export function assertEntryAllowed(mode: CaptureMode, path: EntryPath): void {
  const p = MODE_POLICIES[mode];
  if (!p) throw new CaptureError("INTERNAL");
  if (p.captureDelegatedToOwner && path !== "IMPORT") throw new CaptureError("CAPTURE_DELEGATED_TO_OWNER");
  if (path === "NATIVE_SCANNER" && !p.nativeScannerAllowed) throw new CaptureError("SCANNER_NOT_ALLOWED_FOR_MODE");
  if (path === "RAW_CAMERA" && !p.rawCameraAllowed) throw new CaptureError("RAW_CAMERA_NOT_ALLOWED_FOR_MODE");
  if (path === "IMPORT" && !p.importFileAllowed) throw new CaptureError("IMPORT_NOT_ALLOWED_FOR_MODE");
}
