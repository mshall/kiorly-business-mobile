import type { DeviceKind, SpecialReason } from "./types";

export const SERVICE_UUID_16: Readonly<Record<DeviceKind, string>> = Object.freeze({
  glucose: "1808",
  blood_pressure: "1810",
  pulse_oximeter: "1822",
  thermometer: "1809",
  weight_scale: "181D",
});

const BASE_SUFFIX = "-0000-1000-8000-00805f9b34fb";

export const SERVICE_UUID_128: Readonly<Record<DeviceKind, string>> = Object.freeze({
  glucose: `00001808${BASE_SUFFIX}`,
  blood_pressure: `00001810${BASE_SUFFIX}`,
  pulse_oximeter: `00001822${BASE_SUFFIX}`,
  thermometer: `00001809${BASE_SUFFIX}`,
  weight_scale: `0000181d${BASE_SUFFIX}`,
});

export const CHARACTERISTIC_UUID_16: Readonly<Record<DeviceKind, string>> = Object.freeze({
  glucose: "2A18",
  blood_pressure: "2A35",
  pulse_oximeter: "2A5E",
  thermometer: "2A1C",
  weight_scale: "2A9D",
});

export const CHARACTERISTIC_UUID_128: Readonly<Record<DeviceKind, string>> = Object.freeze({
  glucose: `00002a18${BASE_SUFFIX}`,
  blood_pressure: `00002a35${BASE_SUFFIX}`,
  pulse_oximeter: `00002a5e${BASE_SUFFIX}`,
  thermometer: `00002a1c${BASE_SUFFIX}`,
  weight_scale: `00002a9d${BASE_SUFFIX}`,
});

export const SIG_UNIT_UUID = Object.freeze({
  unitless: 0x2700,
  massKg: 0x2702,
  pascal: 0x2724,
  degreeCelsius: 0x272f,
  degreeFahrenheit: 0x27ac,
  percentage: 0x27ad,
  beatsPerMinute: 0x27af,
  millimetreOfMercury: 0x2781,
  milligramPerDecilitre: 0x27b1,
  millimolePerLitre: 0x27b2,
});

export const SFLOAT_SPECIAL_RAW: Readonly<Record<number, SpecialReason>> = Object.freeze({
  0x07ff: "nan",
  0x0800: "nres",
  0x07fe: "pos_inf",
  0x0801: "rfu",
  0x0802: "neg_inf",
});

export const FLOAT32_SPECIAL_RAW: Readonly<Record<number, SpecialReason>> = Object.freeze({
  0x007fffff: "nan",
  0x00800000: "nres",
  0x007ffffe: "pos_inf",
  0x00800001: "rfu",
  0x00800002: "neg_inf",
});

export const GLUCOSE_MOLAR_MASS_G_PER_MOL = 180.15588;
export const MG_DL_PER_MMOL_L = (GLUCOSE_MOLAR_MASS_G_PER_MOL * 1000) / 10000;
export const MMHG_PER_KPA_DIVISOR_KPA = 0.133322387415;
export const LB_TO_KG = 0.45359237;
export const IN_TO_CM = 2.54;

export const DEFAULT_SCAN_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_FRAMES_PER_CAPTURE = 16;
