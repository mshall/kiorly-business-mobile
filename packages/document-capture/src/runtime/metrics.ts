import { sanitiseTelemetry, type TelemetryEvent } from "../metadata";

/** Closed list of metric events. Anything else is dropped. */
export const METRIC_EVENTS = [
  "capture_started", "capture_completed", "capture_cancelled", "capture_failed", "fallback_used", "page_retaken", "page_deleted", "page_reordered", "quality_shown",
  "upload_prepared", "upload_completed", "upload_failed", "temp_cleanup",
] as const;
export type MetricEventName = (typeof METRIC_EVENTS)[number];

export interface MetricsSink { emit(event: TelemetryEvent): void }

/**
 * Privacy-safe metrics. Only the allowlisted keys of `sanitiseTelemetry` survive (event, mode, adapterId, pageCount, qualityState, errorCode, durationMs,
 * byteSizeBucket, compressionProfile). No request id, no file name, no content, no person identifier, no location can be emitted, even by mistake.
 * A failing sink never breaks capture.
 */
export class CaptureMetrics {
  constructor(private readonly sink?: MetricsSink) {}
  emit(event: MetricEventName, fields: Record<string, unknown> = {}): void {
    if (!this.sink || !(METRIC_EVENTS as readonly string[]).includes(event)) return;
    try { this.sink.emit(sanitiseTelemetry({ ...fields, event })); } catch { /* metrics must never affect the capture flow */ }
  }
}
