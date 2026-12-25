import { ParseFault, Reader, requireZeroBits } from "./bytes";
import { parseDateTime } from "./datetime";
import { roundDecimal } from "./sfloat";
import type { ParseResult } from "./types";

export function parseWeightScale(bytes: Uint8Array): ParseResult {
  try {
    const r = new Reader(bytes);
    const flags = r.u8("flags");
    requireZeroBits(flags, 0xf0, "flags");
    const imperial = (flags & 0x01) !== 0;
    const unitWire: "kg" | "lb" = imperial ? "lb" : "kg";
    const rawWeight = r.u16le("weight");

    let takenAt: string | null = null;
    if ((flags & 0x02) !== 0) {
      const ts = parseDateTime(r, "timestamp", { allowYearZero: false, allowMonthDayZero: false });
      takenAt = ts.iso;
    }

    let userId: number | null = null;
    let userUnknown = false;
    if ((flags & 0x04) !== 0) {
      const rawUser = r.u8("userId");
      if (rawUser === 0xff) userUnknown = true;
      else userId = rawUser;
    }

    let bmiRawTenths: number | null = null;
    let heightWire: number | null = null;
    if ((flags & 0x08) !== 0) {
      bmiRawTenths = r.u16le("bmi");
      const rawHeight = r.u16le("height");
      heightWire = roundDecimal(rawHeight * (imperial ? 0.1 : 0.001), 4);
    }
    r.finish();

    if (rawWeight === 0xffff) {
      if ((flags & 0x08) !== 0) throw new ParseFault("weight");
      return Object.freeze({ status: "special", kind: "weight_scale", special: "unsuccessful", field: "weight", takenAt });
    }

    const unavailableFields: string[] = [];
    if (userUnknown) unavailableFields.push("userId");
    const weight = roundDecimal(rawWeight * (imperial ? 0.01 : 0.005), 4);

    return Object.freeze({
      status: "parsed",
      reading: Object.freeze({
        kind: "weight_scale",
        unitWire,
        weight,
        bmiRawTenths,
        heightWire,
        heightUnit: heightWire === null ? null : imperial ? "in" : "m",
        userId,
        takenAt,
        clockKnown: takenAt !== null,
        timeFault: false,
        sequenceNumber: null,
        statusFlags: Object.freeze([]),
        unavailableFields: Object.freeze(unavailableFields),
      }),
    });
  } catch (err) {
    if (err instanceof ParseFault) return Object.freeze({ status: "malformed", kind: "weight_scale", field: err.field });
    throw err;
  }
}
