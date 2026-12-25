import type { HealthSample, HealthType, RawSample, Source } from "./types";

export const HEALTH_CANONICAL_UNIT: Readonly<Record<HealthType, string>> = Object.freeze({
  steps: "count",
  heart_rate: "bpm",
  resting_heart_rate: "bpm",
  blood_pressure: "mmHg",
  blood_glucose: "mmol/L",
  oxygen_saturation: "%",
  body_temperature: "Cel",
  weight: "kg",
  height: "cm",
  sleep_session: "min",
});

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function isValidRange(range: unknown): range is { from: string; to: string } {
  if (!isObj(range) || typeof range.from !== "string" || typeof range.to !== "string") return false;
  const a = Date.parse(range.from);
  const b = Date.parse(range.to);
  return Number.isFinite(a) && Number.isFinite(b) && a < b;
}

/** Validates raw sample to canonical unit and forces wellness assurance and human-confirm false (never trusts native labels). */
export function normaliseSample(raw: unknown, type: HealthType, source: Source): HealthSample | null {
  if (!isObj(raw)) return null;
  if (typeof raw.value !== "number" || !Number.isFinite(raw.value)) return null;
  if (raw.unit !== HEALTH_CANONICAL_UNIT[type]) return null;
  if (typeof raw.start !== "string" || typeof raw.end !== "string") return null;
  const a = Date.parse(raw.start);
  const b = Date.parse(raw.end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  const origin: HealthSample["origin"] = raw.origin === "device" || raw.origin === "manual_entry" || raw.origin === "unknown" ? raw.origin : "unknown";
  return Object.freeze({
    type,
    value: raw.value,
    unit: HEALTH_CANONICAL_UNIT[type],
    start: raw.start,
    end: raw.end,
    source,
    origin,
    assurance: "consumer_wellness",
    confirmedByHuman: false,
  });
}
