export const QUEUE_FLAG_KEY = "kuxf.queue";
export const QUEUE_VERSION = "0.1.0";
export const CHECK_IN_OFFLINE_CLASS = "E";
export const MAX_LIVE_SURFACE_BYTES = 4096;

export function isQueueEnabled(value: unknown): boolean {
  return value !== false;
}
