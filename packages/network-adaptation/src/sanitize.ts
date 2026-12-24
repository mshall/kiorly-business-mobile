import type { CellularGeneration, EffectiveType, LinkType, RawNetworkSignal } from "./types";

const LINKS: readonly string[] = ["wifi", "cellular", "ethernet", "other", "none", "unknown"];
const GENS: readonly string[] = ["2g", "3g", "4g", "5g"];
const EFFECTIVE: readonly string[] = ["slow-2g", "2g", "3g", "4g"];

const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const num = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
const oneOf = <T extends string>(v: unknown, list: readonly string[]): T | null => (typeof v === "string" && list.includes(v) ? (v as T) : null);

/**
 * Copies only the known fields and drops anything unexpected or out of range. Used by every adapter and by the controller on custom ports,
 * so identifiers a platform might attach (network name, address, carrier) can never travel further.
 */
export function sanitizeSignal(input: unknown): RawNetworkSignal {
  if (typeof input !== "object" || input === null) return { connected: null };
  const s = input as Record<string, unknown>;
  const out: { -readonly [K in keyof RawNetworkSignal]: RawNetworkSignal[K] } = { connected: bool(s.connected) };
  const reach = bool(s.internetReachable); if (reach !== null) out.internetReachable = reach;
  const link = oneOf<LinkType>(s.linkType, LINKS); if (link) out.linkType = link;
  const gen = oneOf<CellularGeneration>(s.cellularGeneration, GENS); if (gen) out.cellularGeneration = gen;
  const eff = oneOf<EffectiveType>(s.effectiveType, EFFECTIVE); if (eff) out.effectiveType = eff;
  const dl = num(s.downlinkMbps, 100_000); if (dl !== null) out.downlinkMbps = dl;
  const rtt = num(s.rttMs, 600_000); if (rtt !== null) out.rttMs = rtt;
  const sd = bool(s.saveData); if (sd !== null) out.saveData = sd;
  const m = bool(s.metered); if (m !== null) out.metered = m;
  return out;
}
