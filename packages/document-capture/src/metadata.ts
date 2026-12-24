import type { ProcessingMetadata } from "./types";

/** Keys that may appear in telemetry or logs. Everything else is dropped. No document content, names, text, locations or identifiers of a person. */
export const TELEMETRY_ALLOWED_KEYS = ["event", "mode", "adapterId", "pageCount", "qualityState", "errorCode", "durationMs", "byteSizeBucket", "compressionProfile"] as const;
export type TelemetryEvent = Partial<Record<(typeof TELEMETRY_ALLOWED_KEYS)[number], string | number>>;

export function sanitiseTelemetry(raw: Record<string, unknown>): TelemetryEvent {
  const out: Record<string, string | number> = {};
  for (const k of TELEMETRY_ALLOWED_KEYS) {
    const v = raw[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "string" && v.length <= 40 && /^[A-Za-z0-9_.-]*$/.test(v)) out[k] = v; // short tokens only: free text never passes
  }
  return out;
}

/** Metadata that goes to the server with an upload. Rebuilt field by field so extra properties (EXIF, GPS, device ids) cannot ride along. */
export function sanitiseProcessingMetadata(m: ProcessingMetadata): ProcessingMetadata {
  return {
    sdkVersion: m.sdkVersion, adapterId: m.adapterId, mode: m.mode, pageCount: m.pageCount,
    transforms: m.transforms.map((t) => ({ op: t.op, by: t.by })),
    originalRetained: m.originalRetained, byteSizeBefore: m.byteSizeBefore, byteSizeAfter: m.byteSizeAfter,
    compressionProfile: m.compressionProfile, durationMs: m.durationMs, onDevice: true,
    ...(m.contentSha256 && /^[a-f0-9]{64}$/.test(m.contentSha256) ? { contentSha256: m.contentSha256 } : {}),
  };
}

/** Size buckets for telemetry, so exact sizes (which can fingerprint a document) are not logged. */
export const byteSizeBucket = (n: number) => (n < 256 * 1024 ? "lt256k" : n < 1024 * 1024 ? "lt1m" : n < 5 * 1024 * 1024 ? "lt5m" : "ge5m");
