import type { ConnectionClass, RawNetworkSignal } from "./types";

/** Kilobit per second boundaries for measured throughput. Below SLOW_BELOW_KBPS is SLOW; from FAST_FROM_KBPS is FAST. */
export const SLOW_BELOW_KBPS = 400;
export const FAST_FROM_KBPS = 4000;
/** Round trip at or above this is SLOW whatever else is reported. */
export const SLOW_RTT_MS = 1500;
const FAST_DOWNLINK_MBPS = 5;
const FAST_RTT_MS = 150;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

export function classFromKbps(kbps: number): ConnectionClass {
  if (!finite(kbps)) return "UNKNOWN";
  return kbps < SLOW_BELOW_KBPS ? "SLOW" : kbps < FAST_FROM_KBPS ? "MODERATE" : "FAST";
}

/** What the platform declares, without measurements of our own. Absence of information is UNKNOWN, never FAST. */
export function declaredClass(s: RawNetworkSignal): ConnectionClass {
  if (s.connected === false || s.internetReachable === false || s.linkType === "none") return "OFFLINE";
  if (finite(s.rttMs) && s.rttMs >= SLOW_RTT_MS) return "SLOW";
  if (s.effectiveType) {
    if (s.effectiveType === "slow-2g" || s.effectiveType === "2g") return "SLOW";
    if (s.effectiveType === "3g") return "MODERATE";
    // "4g" is the top bucket the web API reports, so it only counts as FAST when the numbers agree.
    return finite(s.downlinkMbps) && s.downlinkMbps >= FAST_DOWNLINK_MBPS && finite(s.rttMs) && s.rttMs <= FAST_RTT_MS ? "FAST" : "MODERATE";
  }
  if (s.cellularGeneration) return s.cellularGeneration === "2g" ? "SLOW" : "MODERATE"; // a radio generation is not a speed
  if (finite(s.downlinkMbps)) {
    if (s.downlinkMbps < 0.5) return "SLOW";
    return s.downlinkMbps >= FAST_DOWNLINK_MBPS && finite(s.rttMs) && s.rttMs <= FAST_RTT_MS ? "FAST" : "MODERATE";
  }
  return "UNKNOWN"; // wifi, ethernet, plain navigator.onLine: connected, speed not known
}

/**
 * Final class. OFFLINE is decided by the platform signal alone. A trustworthy measurement (see ThroughputEstimator) replaces UNKNOWN and
 * can move MODERATE or FAST either way, but never lifts a connection the platform declares SLOW.
 */
export function classifyConnection(signal: RawNetworkSignal, measuredKbps?: number | null): ConnectionClass {
  const declared = declaredClass(signal);
  if (declared === "OFFLINE" || declared === "SLOW") return declared;
  if (finite(measuredKbps)) return classFromKbps(measuredKbps);
  return declared;
}
