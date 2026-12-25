export const MEDICAL_DEVICES_VERSION = "0.1.0" as const;
export const MEDICAL_DEVICES_FLAG_KEY = "kuxf.medical_devices" as const;

export const DEVICE_KINDS = ["glucose", "blood_pressure", "pulse_oximeter", "thermometer", "weight_scale"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];

export const UNSUPPORTED_REASONS = [
  "platform",
  "no_native_port",
  "permission_denied",
  "bluetooth_off",
  "kill_switch",
  "device_not_supported",
] as const;
export type UnsupportedReason = (typeof UNSUPPORTED_REASONS)[number];

export interface Unsupported {
  readonly status: "unsupported";
  readonly reason: UnsupportedReason;
}

export function unsupported(reason: UnsupportedReason): Unsupported {
  return Object.freeze({ status: "unsupported", reason });
}

export const CANONICAL_UNIT: Readonly<Record<DeviceKind, string>> = Object.freeze({
  glucose: "mmol/L",
  blood_pressure: "mmHg",
  pulse_oximeter: "%",
  thermometer: "Cel",
  weight_scale: "kg",
});

export type SpecialReason = "nan" | "nres" | "pos_inf" | "neg_inf" | "rfu" | "not_known" | "unsuccessful" | "not_present";

interface ParsedBase {
  readonly takenAt: string | null;
  readonly clockKnown: boolean;
  readonly timeFault: boolean;
  readonly sequenceNumber: number | null;
  readonly statusFlags: readonly string[];
  readonly unavailableFields: readonly string[];
}

export interface GlucoseParsed extends ParsedBase {
  readonly kind: "glucose";
  readonly unitBase: "kg/L" | "mol/L";
  readonly concentration: number;
  readonly sampleType: number | null;
  readonly sampleLocation: number | null;
  readonly timeOffsetMinutes: number | null;
  readonly sensorStatus: number | null;
  readonly baseTimeIso: string;
}

export interface BloodPressureParsed extends ParsedBase {
  readonly kind: "blood_pressure";
  readonly unitWire: "mmHg" | "kPa";
  readonly systolic: number | null;
  readonly diastolic: number | null;
  readonly meanArterial: number | null;
  readonly pulseRate: number | null;
  readonly userId: number | null;
  readonly measurementStatus: number | null;
}

export interface PulseOximeterParsed extends ParsedBase {
  readonly kind: "pulse_oximeter";
  readonly spo2Percent: number;
  readonly pulseRateBpm: number | null;
  readonly pulseAmplitudeIndex: number | null;
  readonly measurementStatus: number | null;
  readonly deviceSensorStatus: number | null;
  readonly clockNotSet: boolean;
}

export interface ThermometerParsed extends ParsedBase {
  readonly kind: "thermometer";
  readonly unitWire: "Cel" | "degF";
  readonly temperature: number;
  readonly temperatureType: number | null;
}

export interface WeightScaleParsed extends ParsedBase {
  readonly kind: "weight_scale";
  readonly unitWire: "kg" | "lb";
  readonly weight: number;
  readonly bmiRawTenths: number | null;
  readonly heightWire: number | null;
  readonly heightUnit: "m" | "in" | null;
  readonly userId: number | null;
}

export type ParsedReading =
  | GlucoseParsed
  | BloodPressureParsed
  | PulseOximeterParsed
  | ThermometerParsed
  | WeightScaleParsed;

export type ParseResult =
  | { readonly status: "parsed"; readonly reading: ParsedReading }
  | { readonly status: "special"; readonly kind: DeviceKind; readonly special: SpecialReason; readonly field: string; readonly takenAt: string | null }
  | { readonly status: "malformed"; readonly kind: DeviceKind; readonly field: string };

export interface Reading {
  readonly kind: DeviceKind;
  readonly value: number;
  readonly unit: string;
  readonly concentrationMgDl: number | null;
  readonly systolicMmHg: number | null;
  readonly diastolicMmHg: number | null;
  readonly meanArterialMmHg: number | null;
  readonly pulseRateBpm: number | null;
  readonly bmi: number | null;
  readonly heightCm: number | null;
  readonly takenAt: string | null;
  readonly deviceClockSkewMs: number | null;
  readonly clockKnown: boolean;
  readonly timeFault: boolean;
  readonly sequenceNumber: number | null;
  readonly source: "device_ble";
  readonly assurance: "consumer_wellness";
  readonly confirmedByHuman: false;
  readonly unavailableFields: readonly string[];
  readonly statusFlags: readonly string[];
}

export interface DiscoveredDevice {
  readonly handle: string;
  readonly name?: string | null;
  readonly rssi?: number;
}

export interface BlePort {
  availability(): Promise<"available" | "off" | "unauthorized" | "unsupported">;
  requestPermission(): Promise<"granted" | "denied">;
  scan(filter: { serviceUuids: string[]; timeoutMs: number }): AsyncIterable<DiscoveredDevice>;
  readMeasurements(deviceHandle: string, kind: DeviceKind): AsyncIterable<Uint8Array>;
}

export type PairResult =
  | { readonly status: "paired"; readonly kind: DeviceKind; readonly deviceHandleHash: string }
  | { readonly status: "not_found"; readonly kind: DeviceKind }
  | { readonly status: "failed"; readonly kind: DeviceKind; readonly stage: "scan" };

export type CaptureResult =
  | {
      readonly status: "captured" | "interrupted";
      readonly kind: DeviceKind;
      readonly deviceHandleHash: string;
      readonly readings: readonly Reading[];
      readonly skippedMalformed: number;
      readonly skippedSpecial: number;
      readonly skippedDuplicate: number;
    }
  | { readonly status: "not_paired"; readonly kind: DeviceKind };

export interface MedicalDevicesConfig {
  readonly ble?: BlePort;
  readonly killSwitch: () => boolean;
  readonly hashHandle: (deviceHandle: string) => string;
  readonly nowMs?: () => number;
  readonly scanTimeoutMs?: number;
  readonly maxFramesPerCapture?: number;
}

export interface MedicalDevicesClient {
  pair(kind: DeviceKind): Promise<PairResult | Unsupported>;
  capture(kind: DeviceKind): Promise<CaptureResult | Unsupported>;
  unpair(kind?: DeviceKind): void;
  pairedDeviceHash(kind: DeviceKind): string | null;
}

export function isMedicalDevicesEnabled(flagValue: boolean | null | undefined): boolean {
  return flagValue !== false;
}
