import { epochMsFromIso } from "./datetime";
import { LB_TO_KG, MG_DL_PER_MMOL_L, MMHG_PER_KPA_DIVISOR_KPA } from "./spec-constants";
import { roundDecimal } from "./sfloat";
import { CANONICAL_UNIT, type ParsedReading, type Reading } from "./types";

function skewMs(takenAt: string | null, clockKnown: boolean, nowMs?: number): number | null {
  if (!clockKnown || takenAt === null || nowMs === undefined || !Number.isFinite(nowMs)) return null;
  return Math.round(nowMs - epochMsFromIso(takenAt));
}

function nonNullPressure(values: readonly (number | null)[]): number {
  const first = values.find((v): v is number => v !== null && Number.isFinite(v));
  if (first === undefined) throw new RangeError("blood pressure reading has no numeric component");
  return first;
}

export function normalise(parsed: ParsedReading, nowMs?: number): Reading {
  const base = {
    takenAt: parsed.takenAt,
    deviceClockSkewMs: skewMs(parsed.takenAt, parsed.clockKnown, nowMs),
    clockKnown: parsed.clockKnown,
    timeFault: parsed.timeFault,
    sequenceNumber: parsed.sequenceNumber,
    source: "device_ble" as const,
    assurance: "consumer_wellness" as const,
    confirmedByHuman: false as const,
    unavailableFields: Object.freeze([...parsed.unavailableFields]),
    statusFlags: Object.freeze([...parsed.statusFlags]),
  };

  if (parsed.kind === "glucose") {
    const mmolPerL = parsed.unitBase === "kg/L"
      ? (parsed.concentration * 100_000) / MG_DL_PER_MMOL_L
      : parsed.concentration * 1000;
    const mmolRounded = roundDecimal(mmolPerL, 6);
    return Object.freeze({
      ...base,
      kind: "glucose",
      value: mmolRounded,
      unit: CANONICAL_UNIT.glucose,
      concentrationMgDl: roundDecimal(mmolRounded * MG_DL_PER_MMOL_L, 3),
      systolicMmHg: null,
      diastolicMmHg: null,
      meanArterialMmHg: null,
      pulseRateBpm: null,
      bmi: null,
      heightCm: null,
    });
  }

  if (parsed.kind === "blood_pressure") {
    const kPa = parsed.unitWire === "kPa";
    const conv = (v: number | null): number | null => (v === null ? null : roundDecimal(kPa ? v / MMHG_PER_KPA_DIVISOR_KPA : v, 3));
    const sys = conv(parsed.systolic);
    const dia = conv(parsed.diastolic);
    const map = conv(parsed.meanArterial);
    return Object.freeze({
      ...base,
      kind: "blood_pressure",
      value: nonNullPressure([sys, map, dia]),
      unit: CANONICAL_UNIT.blood_pressure,
      concentrationMgDl: null,
      systolicMmHg: sys,
      diastolicMmHg: dia,
      meanArterialMmHg: map,
      pulseRateBpm: parsed.pulseRate === null ? null : roundDecimal(parsed.pulseRate, 2),
      bmi: null,
      heightCm: null,
    });
  }

  if (parsed.kind === "pulse_oximeter") {
    return Object.freeze({
      ...base,
      kind: "pulse_oximeter",
      value: roundDecimal(parsed.spo2Percent, 2),
      unit: CANONICAL_UNIT.pulse_oximeter,
      concentrationMgDl: null,
      systolicMmHg: null,
      diastolicMmHg: null,
      meanArterialMmHg: null,
      pulseRateBpm: parsed.pulseRateBpm === null ? null : roundDecimal(parsed.pulseRateBpm, 2),
      bmi: null,
      heightCm: null,
    });
  }

  if (parsed.kind === "thermometer") {
    const celsius = parsed.unitWire === "degF" ? ((parsed.temperature - 32) * 5) / 9 : parsed.temperature;
    return Object.freeze({
      ...base,
      kind: "thermometer",
      value: roundDecimal(celsius, 3),
      unit: CANONICAL_UNIT.thermometer,
      concentrationMgDl: null,
      systolicMmHg: null,
      diastolicMmHg: null,
      meanArterialMmHg: null,
      pulseRateBpm: null,
      bmi: null,
      heightCm: null,
    });
  }

  const kg = parsed.unitWire === "lb" ? parsed.weight * LB_TO_KG : parsed.weight;
  return Object.freeze({
    ...base,
    kind: "weight_scale",
    value: roundDecimal(kg, 4),
    unit: CANONICAL_UNIT.weight_scale,
    concentrationMgDl: null,
    systolicMmHg: null,
    diastolicMmHg: null,
    meanArterialMmHg: null,
    pulseRateBpm: null,
    bmi: parsed.bmiRawTenths === null ? null : roundDecimal(parsed.bmiRawTenths * 0.1, 2),
    heightCm: parsed.heightWire === null
      ? null
      : roundDecimal(parsed.heightUnit === "in" ? parsed.heightWire * 2.54 : parsed.heightWire * 100, 2),
  });
}
