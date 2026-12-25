import { ParseFault, Reader, requireZeroBits } from "./bytes";
import { parseDateTime } from "./datetime";
import { decodeFloat32Word } from "./sfloat";
import type { ParseResult } from "./types";

export function parseThermometer(bytes: Uint8Array): ParseResult {
  try {
    const r = new Reader(bytes);
    const flags = r.u8("flags");
    requireZeroBits(flags, 0xf8, "flags");
    const unitWire: "Cel" | "degF" = (flags & 0x01) !== 0 ? "degF" : "Cel";

    const temp = decodeFloat32Word(r.u32le("temperature"));

    let takenAt: string | null = null;
    if ((flags & 0x02) !== 0) {
      const ts = parseDateTime(r, "timestamp", { allowYearZero: true, allowMonthDayZero: false });
      takenAt = ts.iso;
    }

    let temperatureType: number | null = null;
    if ((flags & 0x04) !== 0) temperatureType = r.u8("temperatureType");
    r.finish();

    if (temp.kind === "special") {
      return Object.freeze({ status: "special", kind: "thermometer", special: temp.special, field: "temperature", takenAt });
    }

    return Object.freeze({
      status: "parsed",
      reading: Object.freeze({
        kind: "thermometer",
        unitWire,
        temperature: temp.value,
        temperatureType,
        takenAt,
        clockKnown: takenAt !== null,
        timeFault: false,
        sequenceNumber: null,
        statusFlags: Object.freeze([]),
        unavailableFields: Object.freeze([]),
      }),
    });
  } catch (err) {
    if (err instanceof ParseFault) return Object.freeze({ status: "malformed", kind: "thermometer", field: err.field });
    throw err;
  }
}
