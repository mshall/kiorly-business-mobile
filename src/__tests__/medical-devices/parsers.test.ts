import {
  CHARACTERISTIC_UUID_16,
  CHARACTERISTIC_UUID_128,
  DEVICE_KINDS,
  MG_DL_PER_MMOL_L,
  SERVICE_UUID_128,
  SERVICE_UUID_16,
  SIG_UNIT_UUID,
  decodeFloat32Word,
  decodeSfloatWord,
  isoFromEpochMs,
  normalise,
  epochMsFromIso,
  parseMeasurement,
} from "../../../packages/medical-devices/src";
import {
  bytesOf,
  dateTimeBytes,
  float32Le,
  i16le,
  packFloat32,
  packSfloat,
  sfloatLe,
  u16le,
  u24le,
} from "../../../packages/medical-devices/src/testing";

const TS_2026_12_25_08_30_00 = { year: 2026, month: 12, day: 25, hours: 8, minutes: 30, seconds: 0 };

describe("CAP-21 UUIDs, units and IEEE float decoders (official Assigned Numbers and GSS tables)", () => {
  it("service and characteristic UUIDs match Assigned Numbers", () => {
    expect(SERVICE_UUID_16).toEqual({ glucose: "1808", blood_pressure: "1810", pulse_oximeter: "1822", thermometer: "1809", weight_scale: "181D" });
    expect(CHARACTERISTIC_UUID_16).toEqual({ glucose: "2A18", blood_pressure: "2A35", pulse_oximeter: "2A5E", thermometer: "2A1C", weight_scale: "2A9D" });
    for (const k of DEVICE_KINDS) {
      expect(SERVICE_UUID_128[k]).toBe(`0000${SERVICE_UUID_16[k].toLowerCase()}-0000-1000-8000-00805f9b34fb`);
      expect(CHARACTERISTIC_UUID_128[k]).toBe(`0000${CHARACTERISTIC_UUID_16[k].toLowerCase()}-0000-1000-8000-00805f9b34fb`);
    }
    expect(SIG_UNIT_UUID.millimetreOfMercury).toBe(0x2781);
    expect(SIG_UNIT_UUID.percentage).toBe(0x27ad);
    expect(SIG_UNIT_UUID.milligramPerDecilitre).toBe(0x27b1);
    expect(SIG_UNIT_UUID.millimolePerLitre).toBe(0x27b2);
    expect(SIG_UNIT_UUID.beatsPerMinute).toBe(0x27af);
  });

  it("SFLOAT special raw codes map exactly and never decode to numbers", () => {
    const cases: Array<[number, string]> = [
      [0x07ff, "nan"],
      [0x0800, "nres"],
      [0x07fe, "pos_inf"],
      [0x0801, "rfu"],
      [0x0802, "neg_inf"],
    ];
    for (const [code, reason] of cases) {
      expect(decodeSfloatWord(code)).toEqual({ kind: "special", special: reason });
      for (const k of DEVICE_KINDS) {
        if (k === "thermometer" || k === "weight_scale") continue;
        const bytes = k === "glucose"
          ? bytesOf(0x02, 1, 0, dateTimeBytes(TS_2026_12_25_08_30_00), u16le(code), 0x11)
          : k === "pulse_oximeter"
            ? bytesOf(0, u16le(code), sfloatLe(70, 0))
            : bytesOf(0, u16le(code), u16le(code), u16le(code));
        const out = parseMeasurement(k, bytes);
        expect(out).toMatchObject({ status: "special", special: reason });
        expect(JSON.stringify(out)).not.toContain('"value":');
      }
    }
  });

  it("32-bit FLOAT special codes match GHSS Table 1.2 and decode normal values", () => {
    expect(decodeFloat32Word(0x007fffff)).toEqual({ kind: "special", special: "nan" });
    expect(decodeFloat32Word(0x00800000)).toEqual({ kind: "special", special: "nres" });
    expect(decodeFloat32Word(0x007ffffe)).toEqual({ kind: "special", special: "pos_inf" });
    expect(decodeFloat32Word(0x00800001)).toEqual({ kind: "special", special: "rfu" });
    expect(decodeFloat32Word(0x00800002)).toEqual({ kind: "special", special: "neg_inf" });
    expect(decodeFloat32Word(packFloat32(375, -1))).toEqual({ kind: "value", value: 37.5 });
    expect(decodeSfloatWord(packSfloat(100, -5))).toEqual({ kind: "value", value: 0.001 });
    expect(decodeSfloatWord(packSfloat(-25, -1))).toEqual({ kind: "value", value: -2.5 });
    expect(decodeFloat32Word(packFloat32(-1250, -2))).toEqual({ kind: "value", value: -12.5 });
  });

  it("seeded property: pack/decode SFLOAT and FLOAT32 round-trip across signed ranges", () => {
    let seed = 0x12345678;
    const next = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed; };
    for (let i = 0; i < 2000; i += 1) {
      const m = (next() % 4096) - 2048;
      const e = (next() % 16) - 8;
      const d = decodeSfloatWord(packSfloat(m, e));
      expect(d.kind).toBe("value");
      if (d.kind === "value") expect(d.value).toBeCloseTo(m * Math.pow(10, e), 9);
      const m32 = (next() % 16777216) - 8388608;
      const e32 = (next() % 200) - 100;
      const d32 = decodeFloat32Word(packFloat32(m32, e32));
      expect(d32.kind).toBe("value");
      if (d32.kind === "value") expect(d32.value).toBeCloseTo(m32 * Math.pow(10, e32), 4);
    }
  });

  it("pure Gregorian epoch math round-trips without Date constructor", () => {
    expect(isoFromEpochMs(0)).toBe("1970-01-01T00:00:00.000Z");
    expect(epochMsFromIso("2024-02-29T12:00:00.000Z")).toBe(1709208000000);
    for (const iso of ["2026-12-25T08:30:00.000Z", "1999-12-31T23:59:59.000Z", "1582-10-15T00:00:00.000Z", "9999-12-31T23:59:59.000Z"]) {
      expect(isoFromEpochMs(epochMsFromIso(iso))).toBe(iso);
    }
  });
});

describe("Glucose Measurement 0x2A18 (GLS_v1.0.1)", () => {
  const baseTime = dateTimeBytes(TS_2026_12_25_08_30_00);

  it("decodes kg/L base (flag bit 2 = 0) to canonical mmol/L and mg/dL with exponent -5 rule", () => {
    const bytes = bytesOf(0x02, u16le(42), baseTime, sfloatLe(100, -5), 0x11);
    const out = parseMeasurement("glucose", bytes);
    expect(out.status).toBe("parsed");
    if (out.status !== "parsed" || out.reading.kind !== "glucose") throw new Error("expected glucose");
    const r = normalise(out.reading);
    expect(r.unit).toBe("mmol/L");
    expect(r.value).toBe(Math.round((100 / MG_DL_PER_MMOL_L) * 1e6) / 1e6);
    expect(r.concentrationMgDl).toBeCloseTo(100, 3);
    expect(r.sequenceNumber).toBe(42);
    expect(r.takenAt).toBe("2026-12-25T08:30:00.000Z");
    expect(out.reading.sampleType).toBe(1);
    expect(out.reading.sampleLocation).toBe(1);
  });

  it("decodes mol/L base (flag bit 2 = 1) with mmol/L = mol/L * 1000", () => {
    const bytes = bytesOf(0x06, u16le(7), baseTime, sfloatLe(55, -4), 0x21);
    const out = parseMeasurement("glucose", bytes);
    if (out.status !== "parsed" || out.reading.kind !== "glucose") throw new Error("expected parsed");
    const r = normalise(out.reading);
    expect(r.value).toBe(5.5);
    expect(r.unit).toBe("mmol/L");
    expect(r.concentrationMgDl).toBe(Math.round(5.5 * 18.015588 * 1000) / 1000);
    expect(out.reading.sampleType).toBe(2);
  });

  it("user-facing takenAt = Base Time + Time Offset (signed minutes), never corrected by skew", () => {
    const plus = parseMeasurement("glucose", bytesOf(0x03, u16le(1), baseTime, i16le(60), sfloatLe(100, -5), 0x11));
    const minus = parseMeasurement("glucose", bytesOf(0x03, u16le(2), baseTime, i16le(-90), sfloatLe(100, -5), 0x11));
    if (plus.status !== "parsed" || minus.status !== "parsed") throw new Error("expected parsed");
    expect(plus.reading.takenAt).toBe("2026-12-25T09:30:00.000Z");
    expect(minus.reading.takenAt).toBe("2026-12-25T07:00:00.000Z");
    const nowMs = epochMsFromIso("2026-12-25T10:00:00.000Z");
    const r = normalise(plus.reading, nowMs);
    expect(r.deviceClockSkewMs).toBe(1800_000);
    expect(r.takenAt).toBe("2026-12-25T09:30:00.000Z");
  });

  it("sample location 0xF is not available; absent concentration returns special not_present", () => {
    const noLoc = parseMeasurement("glucose", bytesOf(0x02, u16le(3), baseTime, sfloatLe(100, -5), 0x1f));
    if (noLoc.status !== "parsed" || noLoc.reading.kind !== "glucose") throw new Error("expected parsed");
    expect(noLoc.reading.sampleLocation).toBeNull();
    expect(noLoc.reading.unavailableFields).toContain("sampleLocation");

    const noConc = parseMeasurement("glucose", bytesOf(0x00, u16le(3), baseTime));
    expect(noConc).toEqual({ status: "special", kind: "glucose", special: "not_present", field: "concentration", takenAt: "2026-12-25T08:30:00.000Z" });
  });

  it("rejects RFU flags, invalid base time, bad nibbles, RFU sensor bits, truncation and trailing bytes", () => {
    const base = bytesOf(0x0a, u16le(1), baseTime, sfloatLe(100, -5), 0x11, u16le(0));
    expect(parseMeasurement("glucose", bytesOf(0x20, u16le(1), baseTime, sfloatLe(100, -5), 0x11))).toMatchObject({ status: "malformed", field: "flags" });
    expect(parseMeasurement("glucose", base.subarray(0, base.length - 1))).toMatchObject({ status: "malformed", field: "sensorStatus" });
    expect(parseMeasurement("glucose", bytesOf(base, 0))).toEqual({ status: "malformed", kind: "glucose", field: "trailing_bytes" });
    const badMonth = bytesOf(0x02, u16le(1), dateTimeBytes({ ...TS_2026_12_25_08_30_00, month: 0 }), sfloatLe(100, -5), 0x11);
    expect(parseMeasurement("glucose", badMonth)).toMatchObject({ status: "malformed", field: "baseTime.month" });
    const badDay = bytesOf(0x02, u16le(1), dateTimeBytes({ ...TS_2026_12_25_08_30_00, day: 0 }), sfloatLe(100, -5), 0x11);
    expect(parseMeasurement("glucose", badDay)).toMatchObject({ status: "malformed", field: "baseTime.day" });
    const feb30 = bytesOf(0x02, u16le(1), dateTimeBytes({ year: 2026, month: 2, day: 30, hours: 1, minutes: 0, seconds: 0 }), sfloatLe(100, -5), 0x11);
    expect(parseMeasurement("glucose", feb30)).toMatchObject({ status: "malformed", field: "baseTime.day" });
    expect(parseMeasurement("glucose", bytesOf(0x02, u16le(1), baseTime, sfloatLe(100, -5), 0x01))).toMatchObject({ status: "malformed", field: "typeSampleLocation.type" });
    expect(parseMeasurement("glucose", bytesOf(0x02, u16le(1), baseTime, sfloatLe(100, -5), 0x15))).toMatchObject({ status: "malformed", field: "typeSampleLocation.sampleLocation" });
    expect(parseMeasurement("glucose", bytesOf(0x0a, u16le(1), baseTime, sfloatLe(100, -5), 0x11, u16le(0x8000)))).toMatchObject({ status: "malformed", field: "sensorStatus" });
  });
});

describe("Blood Pressure Measurement 0x2A35 (BLS_v1.1.1)", () => {
  it("decodes mmHg compound value and all optional fields", () => {
    const bytes = bytesOf(
      0x1e,
      sfloatLe(120, 0), sfloatLe(80, 0), sfloatLe(93, 0),
      dateTimeBytes({ year: 2026, month: 12, day: 25, hours: 7, minutes: 0, seconds: 0 }),
      sfloatLe(72, 0),
      0xff,
      u16le(0x0003),
    );
    const out = parseMeasurement("blood_pressure", bytes);
    if (out.status !== "parsed") throw new Error("expected parsed");
    const r = normalise(out.reading, epochMsFromIso("2026-12-25T07:00:10.000Z"));
    expect(r.systolicMmHg).toBe(120);
    expect(r.diastolicMmHg).toBe(80);
    expect(r.meanArterialMmHg).toBe(93);
    expect(r.value).toBe(120);
    expect(r.unit).toBe("mmHg");
    expect(r.pulseRateBpm).toBe(72);
    expect(r.deviceClockSkewMs).toBe(10000);
    expect(r.unavailableFields).toEqual(["userId"]);
    expect(r.statusFlags).toEqual(["body_movement_detected", "cuff_fit_loose"]);
  });

  it("converts kPa compound values to mmHg (bit 0 = 1)", () => {
    const bytes = bytesOf(0x01, sfloatLe(16, 0), sfloatLe(11, 0), sfloatLe(12, 0));
    const out = parseMeasurement("blood_pressure", bytes);
    if (out.status !== "parsed" || out.reading.kind !== "blood_pressure") throw new Error("expected parsed");
    const r = normalise(out.reading);
    expect(r.systolicMmHg).toBeCloseTo(16 / 0.133322387415, 3);
    expect(r.diastolicMmHg).toBeCloseTo(11 / 0.133322387415, 3);
    expect(r.systolicMmHg).toBeCloseTo(120, 0);
  });

  it("BLS 3.1.1.2 partial NaN subfields become null + unavailableFields; all-NaN is special", () => {
    const partial = parseMeasurement("blood_pressure", bytesOf(0, u16le(0x07ff), sfloatLe(80, 0), sfloatLe(93, 0)));
    expect(partial.status).toBe("parsed");
    if (partial.status !== "parsed" || partial.reading.kind !== "blood_pressure") return;
    expect(partial.reading.systolic).toBeNull();
    expect(partial.reading.diastolic).toBe(80);
    expect(partial.reading.unavailableFields).toContain("systolic");
    expect(normalise(partial.reading).systolicMmHg).toBeNull();

    const allNaN = bytesOf(0, u16le(0x07ff), u16le(0x07ff), u16le(0x07ff));
    expect(parseMeasurement("blood_pressure", allNaN)).toMatchObject({ status: "special", special: "nan", field: "compoundValue" });
  });

  it("year 0 allowed in BLS timestamp yields takenAt null and clockKnown false; month/day 0 rejected", () => {
    const y0 = parseMeasurement("blood_pressure", bytesOf(0x02, sfloatLe(120, 0), sfloatLe(80, 0), sfloatLe(93, 0), dateTimeBytes({ year: 0, month: 12, day: 25, hours: 7, minutes: 0, seconds: 0 })));
    if (y0.status !== "parsed" || y0.reading.kind !== "blood_pressure") throw new Error("expected parsed");
    expect(y0.reading.takenAt).toBeNull();
    expect(y0.reading.clockKnown).toBe(false);
    const m0 = bytesOf(0x02, sfloatLe(120, 0), sfloatLe(80, 0), sfloatLe(93, 0), dateTimeBytes({ year: 2026, month: 0, day: 25, hours: 7, minutes: 0, seconds: 0 }));
    expect(parseMeasurement("blood_pressure", m0)).toMatchObject({ status: "malformed", field: "timestamp.month" });
  });

  it("rejects RFU flags/status bits, 0b11 pulse range, trailing and truncated bytes", () => {
    const core = [sfloatLe(120, 0), sfloatLe(80, 0), sfloatLe(93, 0)];
    expect(parseMeasurement("blood_pressure", bytesOf(0x80, ...core))).toMatchObject({ status: "malformed", field: "flags" });
    expect(parseMeasurement("blood_pressure", bytesOf(0x10, ...core, u16le(0x0040)))).toMatchObject({ status: "malformed", field: "measurementStatus" });
    expect(parseMeasurement("blood_pressure", bytesOf(0x10, ...core, u16le(0x0018)))).toMatchObject({ status: "malformed", field: "measurementStatus.pulseRateRange" });
    expect(parseMeasurement("blood_pressure", bytesOf(0, ...core, 0))).toMatchObject({ status: "malformed", field: "trailing_bytes" });
    expect(parseMeasurement("blood_pressure", bytesOf(0, sfloatLe(120, 0), sfloatLe(80, 0)))).toMatchObject({ status: "malformed", field: "meanArterial" });
  });
});

describe("PLX Spot-Check Measurement 0x2A5E (PLXS_v1.0.1)", () => {
  it("decodes SpO2, PR and every optional field in Table 3.2 order", () => {
    const bytes = bytesOf(
      0x1f,
      sfloatLe(97, 0), sfloatLe(74, 0),
      dateTimeBytes({ year: 2026, month: 12, day: 25, hours: 9, minutes: 0, seconds: 5 }),
      u16le(0x0300),
      u24le(0x10),
      sfloatLe(4, -1),
    );
    const out = parseMeasurement("pulse_oximeter", bytes);
    if (out.status !== "parsed" || out.reading.kind !== "pulse_oximeter") throw new Error("expected parsed");
    expect(out.reading.spo2Percent).toBe(97);
    expect(out.reading.pulseRateBpm).toBe(74);
    expect(out.reading.pulseAmplitudeIndex).toBe(0.4);
    expect(out.reading.clockNotSet).toBe(true);
    expect(out.reading.clockKnown).toBe(false);
    expect(out.reading.statusFlags).toEqual(expect.arrayContaining(["fully_qualified_data", "data_from_measurement_storage", "poor_signal_detected"]));
    const r = normalise(out.reading, 999999);
    expect(r.value).toBe(97);
    expect(r.unit).toBe("%");
    expect(r.deviceClockSkewMs).toBeNull();
  });

  it("SpO2 NaN is special and never numeric; PR NaN is null subfield", () => {
    expect(parseMeasurement("pulse_oximeter", bytesOf(0, u16le(0x07ff), sfloatLe(70, 0)))).toMatchObject({ status: "special", special: "nan", field: "spo2" });
    const prNan = parseMeasurement("pulse_oximeter", bytesOf(0, sfloatLe(96, 0), u16le(0x07ff)));
    if (prNan.status !== "parsed" || prNan.reading.kind !== "pulse_oximeter") throw new Error("expected parsed");
    expect(prNan.reading.pulseRateBpm).toBeNull();
    expect(prNan.reading.unavailableFields).toContain("pulseRate");
  });

  it("rejects RFU flags and RFU status bits (Table 3.3, 3.4, 3.5)", () => {
    expect(parseMeasurement("pulse_oximeter", bytesOf(0x20, sfloatLe(97, 0), sfloatLe(70, 0)))).toMatchObject({ status: "malformed", field: "flags" });
    expect(parseMeasurement("pulse_oximeter", bytesOf(0x02, sfloatLe(97, 0), sfloatLe(70, 0), u16le(1)))).toMatchObject({ status: "malformed", field: "measurementStatus" });
    expect(parseMeasurement("pulse_oximeter", bytesOf(0x04, sfloatLe(97, 0), sfloatLe(70, 0), u24le(0x100000)))).toMatchObject({ status: "malformed", field: "deviceSensorStatus" });
    expect(parseMeasurement("pulse_oximeter", bytesOf(0, sfloatLe(97, 0), sfloatLe(70, 0), 0))).toMatchObject({ status: "malformed", field: "trailing_bytes" });
  });
});

describe("Temperature Measurement 0x2A1C (HTS_v1.0) and Weight Measurement 0x2A9D (WSS_v1.0.1)", () => {
  it("temperature medfloat32 Celsius, Fahrenheit conversion and optional timestamp/type", () => {
    const c = parseMeasurement("thermometer", bytesOf(0, float32Le(366, -1)));
    if (c.status !== "parsed") throw new Error("expected parsed");
    expect(normalise(c.reading).value).toBe(36.6);
    expect(normalise(c.reading).unit).toBe("Cel");

    const f = parseMeasurement("thermometer", bytesOf(0x07, float32Le(986, -1), dateTimeBytes({ year: 2026, month: 12, day: 25, hours: 6, minutes: 15, seconds: 30 }), 0x02));
    if (f.status !== "parsed" || f.reading.kind !== "thermometer") throw new Error("expected parsed");
    const rf = normalise(f.reading);
    expect(rf.value).toBe(37);
    expect(rf.unit).toBe("Cel");
    expect(f.reading.temperatureType).toBe(2);
    expect(f.reading.takenAt).toBe("2026-12-25T06:15:30.000Z");

    expect(parseMeasurement("thermometer", bytesOf(0, u32leLocal(0x007fffff)))).toEqual({ status: "special", kind: "thermometer", special: "nan", field: "temperature", takenAt: null });
    expect(parseMeasurement("thermometer", bytesOf(8, float32Le(366, -1)))).toMatchObject({ status: "malformed", field: "flags" });
    expect(parseMeasurement("thermometer", bytesOf(0, float32Le(366, -1), 0))).toMatchObject({ status: "malformed", field: "trailing_bytes" });
  });

  it("weight SI kg resolution 0.005, Imperial 0.01 lb, BMI/Height pair and 0xFFFF rules", () => {
    const kg = parseMeasurement("weight_scale", bytesOf(0, u16le(14000)));
    if (kg.status !== "parsed") throw new Error("expected parsed");
    expect(normalise(kg.reading).value).toBe(70);

    const imp = parseMeasurement("weight_scale", bytesOf(0x09, u16le(15400), u16le(225), u16le(704)));
    if (imp.status !== "parsed" || imp.reading.kind !== "weight_scale") throw new Error("expected parsed");
    const ri = normalise(imp.reading);
    expect(ri.value).toBe(Math.round(154 * 0.45359237 * 10000) / 10000);
    expect(ri.heightCm).toBe(Math.round(70.4 * 2.54 * 100) / 100);
    expect(ri.bmi).toBe(22.5);

    const siAll = parseMeasurement("weight_scale", bytesOf(0x0e, u16le(14000), dateTimeBytes({ year: 2026, month: 12, day: 25, hours: 8, minutes: 0, seconds: 0 }), 7, u16le(220), u16le(1780)));
    if (siAll.status !== "parsed" || siAll.reading.kind !== "weight_scale") throw new Error("expected parsed");
    const rsi = normalise(siAll.reading);
    expect(rsi.heightCm).toBe(178);
    expect(rsi.bmi).toBe(22);
    expect(rsi.takenAt).toBe("2026-12-25T08:00:00.000Z");

    expect(parseMeasurement("weight_scale", bytesOf(0, u16le(0xffff)))).toMatchObject({ status: "special", special: "unsuccessful", field: "weight" });
    expect(parseMeasurement("weight_scale", bytesOf(0x08, u16le(0xffff), u16le(200), u16le(1700)))).toMatchObject({ status: "malformed", field: "weight" });
    expect(parseMeasurement("weight_scale", bytesOf(0x10, u16le(100)))).toMatchObject({ status: "malformed", field: "flags" });
    expect(parseMeasurement("weight_scale", bytesOf(0, u16le(100), 0))).toMatchObject({ status: "malformed", field: "trailing_bytes" });
  });
});

function u32leLocal(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}
