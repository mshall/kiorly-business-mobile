import { purgeCacheSafe, writeCacheSafe } from "./cache";
import { isHealthType, planConsent } from "./consent";
import { isValidRange, normaliseSample } from "./samples";
import { unsupported } from "./errors";
import { HEALTH_CONSENT_TEXT_VERSION } from "./flag";
import type {
  ConsentPurpose, ConsentStore, ConnectResult, HealthCachePort, HealthPort, HealthSample, HealthType, ReadResult, Source, UnsupportedReason,
} from "./types";

export interface HealthDataConfig {
  readonly ports: readonly HealthPort[];
  /** Returns true when the feature is OFF / killed (host wires kuxf.health_data via isHealthDataEnabled(flag)). */
  readonly killSwitch: () => boolean;
  readonly consent: ConsentStore;
  readonly cache?: HealthCachePort;
  readonly nowIso: () => string;
}

export interface HealthDataClient {
  connect(types: unknown, purpose: unknown): Promise<ConnectResult>;
  readSamples(type: unknown, range: unknown): Promise<ReadResult>;
  disconnect(type: unknown): Promise<void>;
  purgeIfDisabled(): Promise<boolean>;
}

export function createHealthData(config: HealthDataConfig): HealthDataClient {
  const killed = (): boolean => {
    try { return config.killSwitch() === true; } catch { return true; }
  };
  const nowSafe = (): string => {
    try {
      const s = config.nowIso();
      return typeof s === "string" && Number.isFinite(Date.parse(s)) ? s : "1970-01-01T00:00:00.000Z";
    } catch {
      return "1970-01-01T00:00:00.000Z";
    }
  };

  const selectAvailablePort = async (): Promise<{ port: HealthPort | null; reason: UnsupportedReason }> => {
    const ports = Array.isArray(config.ports) ? config.ports : [];
    for (const port of ports) {
      if (!port || typeof port.availability !== "function") continue;
      try {
        if ((await port.availability()) === "available") return { port, reason: "source_unavailable" };
      } catch {
        // try next injected port
      }
    }
    return { port: null, reason: ports.length === 0 ? "no_native_port" : "source_unavailable" };
  };

  return {
    async connect(types, purpose): Promise<ConnectResult> {
      if (killed()) { await purgeCacheSafe(config.cache); return unsupported("kill_switch"); }
      const plan = planConsent(types, purpose);
      if (plan.status !== "ok") return { status: "invalid", reason: plan.reason };
      const { port, reason } = await selectAvailablePort();
      if (!port) return unsupported(reason);
      const requested = plan.items.map((i) => i.type);
      let rawGranted: unknown;
      try {
        const res = await port.requestRead([...requested]);
        rawGranted = res?.granted;
      } catch {
        return unsupported("source_unavailable");
      }
      const rawArr = Array.isArray(rawGranted) ? (rawGranted as unknown[]) : [];
      const granted: HealthType[] = requested.filter((t) => rawArr.includes(t));
      if (granted.length === 0) return { status: "denied", source: port.source as Source, granted: [] };
      try {
        for (const t of granted) {
          await Promise.resolve(config.consent.record({
            type: t, purpose: plan.items[0]!.purpose as ConsentPurpose, textVersion: HEALTH_CONSENT_TEXT_VERSION, recordedAt: nowSafe(), withdrawnAt: null,
          }));
        }
      } catch {
        return { status: "failed", reason: "consent_store_failed" };
      }
      return granted.length === requested.length
        ? { status: "connected", source: port.source, granted }
        : { status: "partial", source: port.source, granted };
    },

    async readSamples(type, range): Promise<ReadResult> {
      if (killed()) { await purgeCacheSafe(config.cache); return unsupported("kill_switch"); }
      if (!isHealthType(type)) return { status: "invalid", reason: "unknown_type" };
      if (!isValidRange(range)) return { status: "invalid", reason: "bad_range" };
      const { port, reason } = await selectAvailablePort();
      if (!port) return unsupported(reason);
      let rawList: unknown;
      try {
        rawList = await port.read(type, { from: range.from, to: range.to });
      } catch {
        return { status: "failed", reason: "read_failed" };
      }
      if (!Array.isArray(rawList)) return { status: "failed", reason: "read_failed" };
      const fromMs = Date.parse(range.from);
      const toMs = Date.parse(range.to);
      const seen = new Set<string>();
      const valid: HealthSample[] = [];
      let dropped = 0;
      for (const item of rawList) {
        const s = normaliseSample(item, type, port.source);
        if (!s) { dropped += 1; continue; }
        const ms = Date.parse(s.start);
        if (ms < fromMs || ms >= toMs) { dropped += 1; continue; }
        const key = `${s.type}|${s.source}|${s.start}|${s.end}|${s.value}`;
        if (seen.has(key)) continue;
        seen.add(key);
        valid.push(s);
      }
      if (valid.length === 0) return { status: "no_data_or_not_permitted" };
      await writeCacheSafe(config.cache, valid);
      return dropped > 0 ? { status: "limited", items: valid } : { status: "samples", items: valid };
    },

    async disconnect(type): Promise<void> {
      if (!isHealthType(type)) return;
      try {
        await Promise.resolve(config.consent.markWithdrawn(type, nowSafe()));
      } catch {
        // cache purge still runs even if consent audit store had an error
      }
      await purgeCacheSafe(config.cache);
    },

    async purgeIfDisabled(): Promise<boolean> {
      if (!killed()) return false;
      await purgeCacheSafe(config.cache);
      return true;
    },
  };
}
