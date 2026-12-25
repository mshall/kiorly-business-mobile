import { ParseFault, Reader, requireZeroBits } from "./bytes";
import { parseDateTime } from "./datetime";
import { decodeSfloatWord } from "./sfloat";
import type { ParseResult } from "./types";

const MEASUREMENT_FLAGS: ReadonlyArray<readonly [number, string]> = [
  [5, "measurement_ongoing"],
  [6, "early_estimated_data"],
  [7, "validated_data"],
  [8, "fully_qualified_data"],
  [9, "data_from_measurement_storage"],
  [10, "data_for_demonstration"],
  [11, "data_for_testing"],
  [12, "calibration_ongoing"],
  [13, "measurement_unavailable"],
  [14, "questionable_measurement_detected"],
  [15, "invalid_measurement_detected"],
];

const DEVICE_SENSOR_FLAGS: ReadonlyArray<readonly [number, string]> = [
  [0, "extended_display_update_ongoing"],
  [1, "equipment_malfunction_detected"],
  [2, "signal_processing_irregularity_detected"],
  [3, "inadequate_signal_detected"],
  [4, "poor_signal_detected"],
  [5, "low_perfusion_detected"],
  [6, "erratic_signal_detected"],
  [7, "non_pulsatile_signal_detected"],
  [8, "questionable_pulse_detected"],
  [9, "signal_analysis_ongoing"],
  [10, "sensor_interference_detected"],
  [11, "sensor_unconnected_to_user"],
  [12, "unknown_sensor_connected"],
  [13, "sensor_displaced"],
  [14, "sensor_malfunctioning"],
  [15, "sensor_disconnected"],
];

function activeNames(mask: number | null, defs: ReadonlyArray<readonly [number, string]>): readonly string[] {
  if (mask === null) return Object.freeze([]);
  return Object.freeze(defs.filter(([bit]) => (mask & (1 << bit)) !== 0).map(([, name]) => name));
}

export function parsePulseOximeter(bytes: Uint8Array): ParseResult {
  try {
    const r = new Reader(bytes);
    const flags = r.u8("flags");
    requireZeroBits(flags, 0xe0, "flags");

    const spo2 = decodeSfloatWord(r.u16le("spo2"));
    const pr = decodeSfloatWord(r.u16le("pulseRate"));

    let takenAt: string | null = null;
    if ((flags & 0x01) !== 0) {
      const ts = parseDateTime(r, "timestamp", { allowYearZero: true, allowMonthDayZero: true });
      takenAt = ts.iso;
    }

    let measurementStatus: number | null = null;
    if ((flags & 0x02) !== 0) {
      const rawMs = r.u16le("measurementStatus");
      requireZeroBits(rawMs, 0x001f, "measurementStatus");
      measurementStatus = rawMs;
    }

    let deviceSensorStatus: number | null = null;
    if ((flags & 0x04) !== 0) {
      const rawDss = r.u24le("deviceSensorStatus");
      requireZeroBits(rawDss, 0xff0000, "deviceSensorStatus");
      deviceSensorStatus = rawDss;
    }

    let pulseAmplitudeIndex: number | null = null;
    let paiUnavailable = false;
    if ((flags & 0x08) !== 0) {
      const pai = decodeSfloatWord(r.u16le("pulseAmplitudeIndex"));
      if (pai.kind === "value") pulseAmplitudeIndex = pai.value;
      else paiUnavailable = true;
    }
    r.finish();

    if (spo2.kind === "special") {
      return Object.freeze({ status: "special", kind: "pulse_oximeter", special: spo2.special, field: "spo2", takenAt });
    }

    const unavailableFields: string[] = [];
    if (pr.kind === "special") unavailableFields.push("pulseRate");
    if (paiUnavailable) unavailableFields.push("pulseAmplitudeIndex");

    const clockNotSet = (flags & 0x10) !== 0;
    const statusFlags = [
      ...activeNames(measurementStatus, MEASUREMENT_FLAGS),
      ...activeNames(deviceSensorStatus, DEVICE_SENSOR_FLAGS),
    ];

    return Object.freeze({
      status: "parsed",
      reading: Object.freeze({
        kind: "pulse_oximeter",
        spo2Percent: spo2.value,
        pulseRateBpm: pr.kind === "value" ? pr.value : null,
        pulseAmplitudeIndex,
        measurementStatus,
        deviceSensorStatus,
        clockNotSet,
        takenAt,
        clockKnown: takenAt !== null && !clockNotSet,
        timeFault: clockNotSet,
        sequenceNumber: null,
        statusFlags: Object.freeze(statusFlags),
        unavailableFields: Object.freeze(unavailableFields),
      }),
    });
  } catch (err) {
    if (err instanceof ParseFault) return Object.freeze({ status: "malformed", kind: "pulse_oximeter", field: err.field });
    throw err;
  }
}
