import { parseBloodPressure } from "./blood-pressure";
import { parseGlucose } from "./glucose";
import { parsePulseOximeter } from "./pulse-oximeter";
import { parseThermometer } from "./thermometer";
import type { DeviceKind, ParseResult } from "./types";
import { DEVICE_KINDS } from "./types";
import { parseWeightScale } from "./weight-scale";

const PARSERS: Readonly<Record<DeviceKind, (bytes: Uint8Array) => ParseResult>> = Object.freeze({
  glucose: parseGlucose,
  blood_pressure: parseBloodPressure,
  pulse_oximeter: parsePulseOximeter,
  thermometer: parseThermometer,
  weight_scale: parseWeightScale,
});

export function parseMeasurement(kind: DeviceKind, bytes: Uint8Array): ParseResult {
  if (!(DEVICE_KINDS as readonly string[]).includes(kind as string)) {
    return Object.freeze({ status: "malformed", kind, field: "kind" });
  }
  if (!(bytes instanceof Uint8Array)) {
    return Object.freeze({ status: "malformed", kind, field: "bytes" });
  }
  return PARSERS[kind](bytes);
}
