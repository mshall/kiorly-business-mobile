import { ParseFault, Reader, requireZeroBits } from "./bytes";
import { isoFromEpochMs, parseDateTime } from "./datetime";
import { decodeSfloatWord } from "./sfloat";
import type { ParseResult, SpecialReason } from "./types";

const SENSOR_FLAGS: ReadonlyArray<readonly [number, string]> = [
  [0, "device_battery_low"],
  [1, "sensor_malfunction"],
  [2, "sample_size_insufficient"],
  [3, "strip_insertion_error"],
  [4, "strip_type_incorrect"],
  [5, "sensor_result_too_high"],
  [6, "sensor_result_too_low"],
  [7, "sensor_temperature_too_high"],
  [8, "sensor_temperature_too_low"],
  [9, "sensor_read_interrupted"],
  [10, "general_device_fault"],
  [11, "time_fault"],
];

export function parseGlucose(bytes: Uint8Array): ParseResult {
  try {
    const r = new Reader(bytes);
    const flags = r.u8("flags");
    requireZeroBits(flags, 0xe0, "flags");
    const sequenceNumber = r.u16le("sequenceNumber");
    const base = parseDateTime(r, "baseTime", { allowYearZero: false, allowMonthDayZero: false });
    if (base.epochMs === null || base.iso === null) throw new ParseFault("baseTime");

    let timeOffsetMinutes: number | null = null;
    if ((flags & 0x01) !== 0) timeOffsetMinutes = r.i16le("timeOffset");
    const userMs = base.epochMs + (timeOffsetMinutes ?? 0) * 60_000;
    const takenAt = isoFromEpochMs(userMs);

    let concentration: number | null = null;
    let concentrationSpecial: SpecialReason | null = null;
    const unitBase: "kg/L" | "mol/L" = (flags & 0x04) !== 0 ? "mol/L" : "kg/L";
    let sampleType: number | null = null;
    let sampleLocation: number | null = null;
    const unavailableFields: string[] = [];

    if ((flags & 0x02) !== 0) {
      const decoded = decodeSfloatWord(r.u16le("concentration"));
      if (decoded.kind === "value") concentration = decoded.value;
      else concentrationSpecial = decoded.special;

      const tsl = r.u8("typeSampleLocation");
      const typeNibble = (tsl >>> 4) & 0x0f;
      const locNibble = tsl & 0x0f;
      if (typeNibble < 0x1 || typeNibble > 0xa) throw new ParseFault("typeSampleLocation.type");
      if (!(locNibble >= 0x1 && locNibble <= 0x4) && locNibble !== 0x0f) {
        throw new ParseFault("typeSampleLocation.sampleLocation");
      }
      sampleType = typeNibble;
      if (locNibble === 0x0f) unavailableFields.push("sampleLocation");
      else sampleLocation = locNibble;
    }

    let sensorStatus: number | null = null;
    if ((flags & 0x08) !== 0) {
      const rawStatus = r.u16le("sensorStatus");
      requireZeroBits(rawStatus, 0xf000, "sensorStatus");
      sensorStatus = rawStatus;
    }
    r.finish();

    if (concentration === null || concentrationSpecial !== null) {
      return Object.freeze({
        status: "special",
        kind: "glucose",
        special: concentrationSpecial ?? "not_present",
        field: "concentration",
        takenAt,
      });
    }

    const statusFlags = sensorStatus === null ? [] : SENSOR_FLAGS.filter(([bit]) => (sensorStatus & (1 << bit)) !== 0).map(([, name]) => name);
    const timeFault = sensorStatus !== null && (sensorStatus & 0x0800) !== 0;

    return Object.freeze({
      status: "parsed",
      reading: Object.freeze({
        kind: "glucose",
        unitBase,
        concentration,
        sampleType,
        sampleLocation,
        timeOffsetMinutes,
        sensorStatus,
        baseTimeIso: isoFromEpochMs(base.epochMs),
        takenAt,
        clockKnown: !timeFault,
        timeFault,
        sequenceNumber,
        statusFlags: Object.freeze(statusFlags),
        unavailableFields: Object.freeze(unavailableFields),
      }),
    });
  } catch (err) {
    if (err instanceof ParseFault) return Object.freeze({ status: "malformed", kind: "glucose", field: err.field });
    throw err;
  }
}
