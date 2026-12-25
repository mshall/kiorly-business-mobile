import { ParseFault, Reader, requireZeroBits } from "./bytes";
import { parseDateTime } from "./datetime";
import { decodeSfloatWord } from "./sfloat";
import type { ParseResult, SpecialReason } from "./types";

const STATUS_FLAGS: ReadonlyArray<readonly [number, string]> = [
  [0, "body_movement_detected"],
  [1, "cuff_fit_loose"],
  [2, "irregular_pulse_detected"],
  [5, "measurement_position_improper"],
];

function sfloatOrNull(r: Reader, field: string): { value: number | null; special: SpecialReason | null } {
  const decoded = decodeSfloatWord(r.u16le(field));
  return decoded.kind === "value" ? { value: decoded.value, special: null } : { value: null, special: decoded.special };
}

export function parseBloodPressure(bytes: Uint8Array): ParseResult {
  try {
    const r = new Reader(bytes);
    const flags = r.u8("flags");
    requireZeroBits(flags, 0xe0, "flags");
    const unitWire: "mmHg" | "kPa" = (flags & 0x01) !== 0 ? "kPa" : "mmHg";

    const sys = sfloatOrNull(r, "systolic");
    const dia = sfloatOrNull(r, "diastolic");
    const map = sfloatOrNull(r, "meanArterial");

    let takenAt: string | null = null;
    if ((flags & 0x02) !== 0) {
      const ts = parseDateTime(r, "timestamp", { allowYearZero: true, allowMonthDayZero: false });
      takenAt = ts.iso;
    }

    let pulseRate: number | null = null;
    let pulseSpecial: SpecialReason | null = null;
    if ((flags & 0x04) !== 0) {
      const pr = sfloatOrNull(r, "pulseRate");
      pulseRate = pr.value;
      pulseSpecial = pr.special;
    }

    let userId: number | null = null;
    let userUnknown = false;
    if ((flags & 0x08) !== 0) {
      const rawUser = r.u8("userId");
      if (rawUser === 0xff) userUnknown = true;
      else userId = rawUser;
    }

    let measurementStatus: number | null = null;
    if ((flags & 0x10) !== 0) {
      const rawMs = r.u16le("measurementStatus");
      requireZeroBits(rawMs, 0xffc0, "measurementStatus");
      if ((rawMs & 0x18) === 0x18) throw new ParseFault("measurementStatus.pulseRateRange");
      measurementStatus = rawMs;
    }
    r.finish();

    const unavailableFields: string[] = [];
    if (sys.value === null) unavailableFields.push("systolic");
    if (dia.value === null) unavailableFields.push("diastolic");
    if (map.value === null) unavailableFields.push("meanArterial");
    if (pulseSpecial !== null) unavailableFields.push("pulseRate");
    if (userUnknown) unavailableFields.push("userId");

    if (sys.value === null && dia.value === null && map.value === null) {
      return Object.freeze({
        status: "special",
        kind: "blood_pressure",
        special: sys.special ?? dia.special ?? map.special ?? "not_present",
        field: "compoundValue",
        takenAt,
      });
    }

    const statusFlags = measurementStatus === null ? [] : STATUS_FLAGS.filter(([bit]) => (measurementStatus & (1 << bit)) !== 0).map(([, name]) => name);
    if (measurementStatus !== null) {
      const prRange = (measurementStatus >>> 3) & 0x03;
      if (prRange === 1) statusFlags.push("pulse_rate_above_range");
      else if (prRange === 2) statusFlags.push("pulse_rate_below_range");
    }

    return Object.freeze({
      status: "parsed",
      reading: Object.freeze({
        kind: "blood_pressure",
        unitWire,
        systolic: sys.value,
        diastolic: dia.value,
        meanArterial: map.value,
        pulseRate,
        userId,
        measurementStatus,
        takenAt,
        clockKnown: takenAt !== null,
        timeFault: false,
        sequenceNumber: null,
        statusFlags: Object.freeze(statusFlags),
        unavailableFields: Object.freeze(unavailableFields),
      }),
    });
  } catch (err) {
    if (err instanceof ParseFault) return Object.freeze({ status: "malformed", kind: "blood_pressure", field: err.field });
    throw err;
  }
}
