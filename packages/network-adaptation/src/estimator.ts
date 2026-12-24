/** Measured throughput from the app's own transfers. Sizes and times only: no URLs, no names. */
export const MIN_SAMPLE_BYTES = 16 * 1024; // smaller transfers measure latency, not bandwidth
export const MIN_SAMPLES = 3; // no verdict from fewer
export const SAMPLE_MAX_AGE_MS = 5 * 60_000; // an old measurement says nothing about the network now
const ALPHA = 0.3;
const MAX_KBPS = 1_000_000;

export interface ThroughputSample { readonly bytes: number; readonly ms: number }

export class ThroughputEstimator {
  private ewma: number | null = null;
  private count = 0;
  private lastAt = 0;
  constructor(private readonly now: () => number = Date.now) {}

  /** Returns true when the sample was used. Ignores tiny, instant, negative and non-finite samples. */
  record(sample: ThroughputSample): boolean {
    const { bytes, ms } = sample;
    if (!Number.isFinite(bytes) || !Number.isFinite(ms) || bytes < MIN_SAMPLE_BYTES || ms <= 0) return false;
    const kbps = Math.min(MAX_KBPS, (bytes * 8) / ms); // bits per millisecond equals kilobits per second
    const t = this.now();
    if (this.ewma === null || t - this.lastAt > SAMPLE_MAX_AGE_MS) { this.ewma = kbps; this.count = 1; } // stale history is dropped, not blended
    else { this.ewma = ALPHA * kbps + (1 - ALPHA) * this.ewma; this.count += 1; }
    this.lastAt = t;
    return true;
  }

  /** Kilobits per second, or null when there are too few or only stale samples. */
  kbps(): number | null {
    if (this.ewma === null || this.count < MIN_SAMPLES || this.now() - this.lastAt > SAMPLE_MAX_AGE_MS) return null;
    return this.ewma;
  }

  reset(): void { this.ewma = null; this.count = 0; this.lastAt = 0; }
}
