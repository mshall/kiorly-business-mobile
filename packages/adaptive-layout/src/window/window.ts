export interface WindowMetrics { readonly width: number; readonly height: number; readonly fontScale: number }
/** Absence is a small portrait phone: compact in both directions, normal text. */
export const FALLBACK_METRICS: WindowMetrics = { width: 360, height: 640, fontScale: 1 };

export function normalizeMetrics(input: unknown): WindowMetrics {
  if (typeof input !== "object" || input === null) return FALLBACK_METRICS;
  const s = input as Record<string, unknown>;
  const dim = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const fs = typeof s.fontScale === "number" && Number.isFinite(s.fontScale) ? Math.min(4, Math.max(0.5, s.fontScale)) : 1;
  return { width: dim(s.width, FALLBACK_METRICS.width), height: dim(s.height, FALLBACK_METRICS.height), fontScale: fs };
}

/** Port to the platform window (Dimensions and PixelRatio in the app, `innerWidth` on web). The app implements it; nothing global is read here. */
export interface WindowPort {
  get(): WindowMetrics;
  subscribe?(cb: (m: WindowMetrics) => void): () => void;
}
export const createStaticWindowPort = (m: { width: number; height: number; fontScale?: number }): WindowPort => { const v = normalizeMetrics(m); return { get: () => v }; };
export const fallbackWindowPort: WindowPort = { get: () => FALLBACK_METRICS };
