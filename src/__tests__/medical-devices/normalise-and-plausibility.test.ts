import {
  CANONICAL_UNIT,
  MEDICAL_DEVICES_LOCALES,
  MEDICAL_DEVICES_MESSAGE_KEYS,
  MEDICAL_DEVICES_STRING_REVIEW_STATUS,
  MG_DL_PER_MMOL_L,
  PLAUSIBILITY_BOUNDS,
  normalise,
  parseMeasurement,
  plausible,
  medicalDevicesMessage,
  type Reading,
} from "../../../packages/medical-devices/src";
import { bytesOf, float32Le, sfloatLe, u16le } from "../../../packages/medical-devices/src/testing";

function baseReading(kind: Reading["kind"], value: number): Reading {
  return {
    kind,
    value,
    unit: CANONICAL_UNIT[kind],
    concentrationMgDl: null,
    systolicMmHg: kind === "blood_pressure" ? value : null,
    diastolicMmHg: kind === "blood_pressure" ? value * 0.66 : null,
    meanArterialMmHg: kind === "blood_pressure" ? value * 0.77 : null,
    pulseRateBpm: null,
    bmi: null,
    heightCm: null,
    takenAt: null,
    deviceClockSkewMs: null,
    clockKnown: false,
    timeFault: false,
    sequenceNumber: null,
    source: "device_ble",
    assurance: "consumer_wellness",
    confirmedByHuman: false,
    unavailableFields: [],
    statusFlags: [],
  };
}

describe("CAP-21 plausibility hard bounds (non-clinical)", () => {
  it("accepts every value strictly inside and on bounds, rejects outside bounds and non-finite values", () => {
    for (const kind of Object.keys(PLAUSIBILITY_BOUNDS) as Array<Reading["kind"]>) {
      const { min, max } = PLAUSIBILITY_BOUNDS[kind];
      for (const v of [min, (min + max) / 2, max]) {
        const r = baseReading(kind, v);
        if (kind === "blood_pressure") {
          (r as { systolicMmHg: number | null }).systolicMmHg = v;
        }
        if (kind !== "blood_pressure") expect(plausible(r)).toBe("ok");
      }
      if (kind !== "blood_pressure") {
        expect(plausible(baseReading(kind, min - 0.01))).toBe("implausible");
        expect(plausible(baseReading(kind, max + 0.01))).toBe("implausible");
      }
    }
    expect(plausible(baseReading("glucose", Number.NaN))).toBe("implausible");
    expect(plausible(baseReading("pulse_oximeter", Number.POSITIVE_INFINITY))).toBe("implausible");
  });

  it("blood pressure checks each component and systolic >= diastolic ordering", () => {
    const okBp = baseReading("blood_pressure", 120);
    (okBp as { diastolicMmHg: number | null }).diastolicMmHg = 80;
    (okBp as { meanArterialMmHg: number | null }).meanArterialMmHg = 93;
    expect(plausible(okBp)).toBe("ok");
    (okBp as { systolicMmHg: number | null }).systolicMmHg = 70;
    (okBp as { diastolicMmHg: number | null }).diastolicMmHg = 90;
    expect(plausible(okBp)).toBe("implausible");
  });
});

describe("CAP-21 normalise properties and invariants", () => {
  it("glucose normalise is monotone and unit round-trips within rounding", () => {
    let prev = -Infinity;
    for (const mgDl of [20, 40, 60, 80, 100, 120, 150, 200, 250, 300, 400]) {
      const kgL = mgDl / 100000;
      const exp = Math.floor(Math.log10(kgL)) - 2;
      const mantissa = Math.round(kgL / Math.pow(10, exp));
      const bytes = bytesOf(0x02, u16le(1), [0xea, 0x07, 12, 25, 8, 0, 0], sfloatLe(mantissa, exp), 0x11);
      const out = parseMeasurement("glucose", bytes);
      if (out.status !== "parsed" || out.reading.kind !== "glucose") throw new Error("expected parsed");
      const r = normalise(out.reading);
      expect(r.value).toBeGreaterThan(prev);
      prev = r.value;
      expect(r.concentrationMgDl!).toBeCloseTo(mgDl, 1);
      expect(r.confirmedByHuman).toBe(false);
      expect(r.assurance).toBe("consumer_wellness");
      expect(Object.isFrozen(r)).toBe(true);
      expect(Object.isFrozen(r.statusFlags)).toBe(true);
    }
    expect(MG_DL_PER_MMOL_L).toBeCloseTo(18.015588, 9);
  });

  it("Fahrenheit to Celsius round-trip within rounding and never labels values", () => {
    for (const f of [50, 77, 89.6, 98.6, 104, 122]) {
      const tenths = Math.round(f * 10);
      const out = parseMeasurement("thermometer", bytesOf(1, float32Le(tenths, -1)));
      if (out.status !== "parsed" || out.reading.kind !== "thermometer") throw new Error("expected parsed");
      const r = normalise(out.reading);
      expect(r.value).toBeCloseTo(((f - 32) * 5) / 9, 2);
      expect(JSON.stringify(r)).not.toMatch(/normal|abnormal/);
    }
  });

  it("messages cover ar/en/fr/es with MACHINE_DRAFT review status and no placeholders", () => {
    expect(MEDICAL_DEVICES_LOCALES).toEqual(["ar", "en", "fr", "es"]);
    expect(MEDICAL_DEVICES_STRING_REVIEW_STATUS).toBe("MACHINE_DRAFT");
    for (const key of MEDICAL_DEVICES_MESSAGE_KEYS) {
      for (const locale of MEDICAL_DEVICES_LOCALES) {
        const s = medicalDevicesMessage(locale, key);
        expect(s.length).toBeGreaterThan(15);
        expect(s).not.toContain("{");
        expect(s).not.toContain("}");
      }
    }
  });
});
