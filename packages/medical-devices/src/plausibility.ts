import type { DeviceKind, Reading } from "./types";

export interface PlausibilityRule {
  readonly min: number;
  readonly max: number;
}

export const PLAUSIBILITY_BOUNDS: Readonly<Record<DeviceKind, PlausibilityRule>> = Object.freeze({
  glucose: Object.freeze({ min: 0.5, max: 60 }),
  blood_pressure: Object.freeze({ min: 15, max: 350 }),
  pulse_oximeter: Object.freeze({ min: 0, max: 100 }),
  thermometer: Object.freeze({ min: 10, max: 50 }),
  weight_scale: Object.freeze({ min: 0.5, max: 650 }),
});

export const BP_COMPONENT_BOUNDS = Object.freeze({
  systolicMmHg: Object.freeze({ min: 30, max: 350 }),
  diastolicMmHg: Object.freeze({ min: 15, max: 250 }),
  meanArterialMmHg: Object.freeze({ min: 20, max: 300 }),
});

function inBounds(value: number | null, min: number, max: number): boolean {
  return value === null || (Number.isFinite(value) && value >= min && value <= max);
}

export function plausible(reading: Reading): "ok" | "implausible" {
  if (!reading || typeof reading.value !== "number" || !Number.isFinite(reading.value)) return "implausible";
  const b = PLAUSIBILITY_BOUNDS[reading.kind];
  if (!b || reading.value < b.min || reading.value > b.max) return "implausible";

  if (reading.kind === "blood_pressure") {
    const sb = BP_COMPONENT_BOUNDS.systolicMmHg;
    const db = BP_COMPONENT_BOUNDS.diastolicMmHg;
    const mb = BP_COMPONENT_BOUNDS.meanArterialMmHg;
    if (!inBounds(reading.systolicMmHg, sb.min, sb.max)) return "implausible";
    if (!inBounds(reading.diastolicMmHg, db.min, db.max)) return "implausible";
    if (!inBounds(reading.meanArterialMmHg, mb.min, mb.max)) return "implausible";
    if (reading.systolicMmHg !== null && reading.diastolicMmHg !== null && reading.systolicMmHg < reading.diastolicMmHg) {
      return "implausible";
    }
  }
  return "ok";
}
