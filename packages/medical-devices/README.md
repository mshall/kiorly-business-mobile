# @kiorly/medical-devices

KUXF CAP-21 (KUXF-19) pure Bluetooth SIG medical-device measurement package, version `0.1.0`. Pure TypeScript, zero runtime or peer dependencies, no native BLE module, no Expo/React Native imports, no clock/random/timers/network/console access inside `src`.

This package parses standard GATT characteristic bytes into structured values, normalises them to canonical units, applies wide non-clinical plausibility bounds and exposes an injected `BlePort` client contract. It never writes to a chart, never raises a clinical alert, never labels a value normal or abnormal, and never marks a value confirmed by a human.

## Flag and kill switch

- Exported flag key: `MEDICAL_DEVICES_FLAG_KEY = "kuxf.medical_devices"`. At 0.1.0 this flag is **proposed, not yet registered in contracts** (`flags/catalogue.json` is owned by another active claim; flag registration is routed separately). Default policy is ON (`isMedicalDevicesEnabled(flag)` is true unless `flag === false`).
- Runtime kill switch is injected: `killSwitch: () => boolean` returns `true` when the feature is OFF (wire `killSwitch: () => !isMedicalDevicesEnabled(flag)`). Every entry point checks it before and after async BLE steps and per captured frame; if it returns true (or throws), calls return `{ status: "unsupported", reason: "kill_switch" }` and any in-memory captured batch is discarded. The package stores nothing persistently, so previously stored product data is untouched.

## Official specification sources (read before implementation)

- Assigned Numbers HTML (`https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/Assigned_Numbers/out/en/index-en.html`): service UUIDs `0x1808` Glucose, `0x1810` Blood Pressure, `0x1809` Health Thermometer, `0x1822` Pulse Oximeter, `0x181D` Weight Scale; characteristic UUIDs `0x2A18` Glucose Measurement, `0x2A35` Blood Pressure Measurement, `0x2A1C` Temperature Measurement, `0x2A5E` PLX Spot-Check Measurement, `0x2A9D` Weight Measurement; unit codes (mmHg `0x2781`, pascal `0x2724`, percentage `0x27AD`, beats/min `0x27AF`, mg/dL `0x27B1`, mmol/L `0x27B2`, Celsius `0x272F`, Fahrenheit `0x27AC`).
- Blood Pressure Service `BLS_v1.1.1` HTML: compound value = Systolic, Diastolic and MAP SFLOATs in that order, LSO first; unavailable subfields use IEEE SFLOAT NaN (`0x07FF`) individually; month/day 0 forbidden, year 0 allowed; flags bits 5-7 RFU; Measurement Status bits 6-15 RFU and pulse-rate-range bits 3-4 value `0b11` RFU (from official GSS YAML `org.bluetooth.characteristic.blood_pressure_measurement.yaml`).
- Glucose Service `GLS_v1.0.1` HTML and GSS YAML: flags, sequence number, Base Time (year/month/day 0 forbidden), Time Offset int16 minutes where user-facing time = Base Time + Time Offset, base unit `kg/L` when flag bit 2 = 0 (`mg/dL -> kg/L` shifts SFLOAT exponent by -5, so `mg/dL = kg/L * 100000`) and `mol/L` when bit 2 = 1 (`mmol/L -> mol/L` shifts exponent by -3, so `mmol/L = mol/L * 1000`), Glucose Concentration and Type-Sample Location always co-present as 3 bytes, Type-Sample Location nibble ranges (Type `0x1..0xA`, Sample Location `0x1..0x4` or `0xF` not available), Sensor Status Annunciation bits 12-15 RFU with bit 11 time fault.
- Health Thermometer Service `HTS_v1.0` HTML and GSS YAML: Temperature Measurement `0x2A1C` uses medfloat32 (32-bit FLOAT) value, flags bit 0 unit (0 Celsius, 1 Fahrenheit), bit 1 timestamp (month/day 0 forbidden, year 0 allowed), bit 2 Temperature Type uint8, bits 3-7 RFU. HTS 3.1.1.2 specifies NaN `0x007FFFFF`; all five 32-bit FLOAT special values confirmed in GHSS HTML Table 1.2 (`0x007FFFFE` +Inf, `0x007FFFFF` NaN, `0x00800000` NRes, `0x00800001` RFU, `0x00800002` -Inf).
- Continuous Glucose Monitoring Service `CGMS_v1.0.2` HTML section 3.1.1.3 and GSS: SFLOAT is a 16-bit word comprising a signed 4-bit exponent (bits 15-12) followed by a signed 12-bit mantissa (bits 11-0), little-endian on wire. SFLOAT special raw words (BLS Table 4.1, GLS 4.1, PLXS 5.1, CGMS Table 3.8): `0x07FF` NaN, `0x0800` NRes, `0x07FE` +Inf, `0x0801` RFU, `0x0802` -Inf.
- Pulse Oximeter Service `PLXS_v1.0.1` HTML: PLX Spot-Check Measurement `0x2A5E` layout: Flags (1B), SpO2 SFLOAT, PR SFLOAT, Timestamp (7B, flag bit 0), Measurement Status (uint16, bit 1), Device and Sensor Status (uint24, bit 2), Pulse Amplitude Index (SFLOAT, bit 3). Flag bit 4 = Device Clock is Not Set (informational, no bytes). RFU rules: flags bits 5-7 zero, Measurement Status bits 0-4 zero (Table 3.4), Device and Sensor Status bits 16-23 zero (Table 3.5). Unavailable SpO2/PR/PAI reported as SFLOAT NaN.
- Weight Scale Service `WSS_v1.0.1` HTML and GSS YAML: Weight uint16 at resolution `0.005 kg` (flag bit 0 = 0) or `0.01 lb` (bit 0 = 1); Time Stamp (bit 1, year/month/day 0 forbidden); User ID uint8 (bit 2, `0xFF` unknown); BMI uint16 `0.1 kg/m2` and Height uint16 (`0.001 m` SI or `0.1 in` imperial) pair (bit 3); flags bits 4-7 RFU. Special Weight `0xFFFF` = Measurement Unsuccessful (3.2.1.2) and requires all optional fields other than Time Stamp and User ID disabled (parser rejects `0xFFFF` combined with BMI/Height flag as malformed).

### Conversion constants not stated as decimals in service HTML

- Glucose molar mass `C6H12O6` = `180.15588 g/mol` (IUPAC standard atomic weights) gives exact mass/molar conversion `1 mmol/L = 18.015588 mg/dL` (exported as `MG_DL_PER_MMOL_L`). Glucose canonical unit is `mmol/L` (aligned with `@kiorly/health-data`), and `concentrationMgDl` is also returned explicitly.
- kPa to mmHg uses exact conventional definition `1 mmHg = 133.322387415 Pa` (`0.133322387415 kPa`, exported as `MMHG_PER_KPA_DIVISOR_KPA`). SI/Imperial weight uses exact `1 lb = 0.45359237 kg` and `1 in = 2.54 cm`.
- GATT Date Time has no timezone offset field: non-zero dates are interpreted as UTC deterministically using pure Gregorian integer math (`DateTime` -> ISO `...Z`), and timestamps are **never** shifted by measured clock skew. `deviceClockSkewMs = nowMs() - takenAt` is computed only when `clockKnown` is true and `nowMs` is injected; device clock faults or clock-not-set flags make `clockKnown: false` and skew `null`.

## Public API

- `parseMeasurement(kind, bytes)` returns a closed union:
  - `{ status: "parsed", reading: ParsedReading }`
  - `{ status: "special", kind, special, field, takenAt }` for IEEE special values, glucose concentration absent, PLX SpO2 unavailable or weight `0xFFFF` unsuccessful (special codes are **never** converted to finite numbers). Individual unavailable BP subfields (BLS 3.1.1.2) or PR/PAI values stay `parsed` with `null` in that subfield and its name in `unavailableFields`; if all three BP pressures are unavailable it returns `special`.
  - `{ status: "malformed", kind, field }` for truncation, trailing bytes, RFU flag/status bits set, invalid DateTime fields, or non-`Uint8Array` input. `field` is a fixed identifier string only — never raw bytes or device values.
- `normalise(parsed, nowMs?)` returns immutable `Reading` with canonical `value`/`unit` aligned with `@kiorly/health-data` (`mmol/L`, `mmHg`, `%`, `Cel`, `kg`), explicit component fields (`concentrationMgDl`, `systolicMmHg`, `diastolicMmHg`, `meanArterialMmHg`, `pulseRateBpm`, `bmi`, `heightCm`), `takenAt` (unchanged by skew), `deviceClockSkewMs`, `sequenceNumber`, `source: "device_ble"`, `assurance: "consumer_wellness"`, `confirmedByHuman: false`, `unavailableFields` and device `statusFlags`. For blood pressure `value` is systolic when present else MAP else diastolic; always read `systolicMmHg`/`diastolicMmHg` together.
- `plausible(reading)` returns `"ok"` or `"implausible"` using wide engineering bounds (`PLAUSIBILITY_BOUNDS`, `BP_COMPONENT_BOUNDS`) and systolic >= diastolic ordering only. These are **not** clinical reference ranges or thresholds.
- `BlePort` and `createMedicalDevices({ ble?, killSwitch, hashHandle, nowMs?, scanTimeoutMs?, maxFramesPerCapture? })`:
  - `pair(kind)`: scans by the kind's 128-bit service UUID (never guesses kind from device name), takes the first device with a non-empty opaque handle and closes the scan iterator (`return()`). Keeps the raw handle only in closure memory and returns `{ status: "paired", kind, deviceHandleHash }` (or `not_found` / `failed`). `hashHandle` must be a caller-supplied salted cryptographic hash in production (package never imports Node crypto).
  - `capture(kind)`: requires a prior `pair` for that kind (else `{ status: "not_paired", kind }`), reads up to `maxFramesPerCapture` (default 16) frames or stream completion, closes the stream iterator in `finally`, deduplicates by `(deviceHandleHash, sequenceNumber, takenAt)` via JSON-encoded `buildIdempotencyKey`, counts `skippedMalformed`/`skippedSpecial`/`skippedDuplicate` so nothing is silently dropped, and returns `captured` or `interrupted` (on mid-stream error, preserving already-decoded valid readings and never leaking native error text).
  - Every call enforces permission-at-use (`requestPermission()` on `unauthorized`, denial returns `permission_denied`), Bluetooth state mapping (`off` -> `bluetooth_off`, `unsupported` -> `platform`), `device_not_supported` for unknown kinds and `no_native_port` when `ble` is absent.
- `medicalDevicesMessage(locale, key)` provides 3 strings in `ar`/`en`/`fr`/`es` (`MACHINE_DRAFT`; human/native review is a founder-held release step, not claimed here).

## Adoption boundaries (not in this package)

- Native iOS/Android/Huawei BLE adapters need native development builds and physical devices; Huawei/HarmonyOS BLE facts remain UNVERIFIED in discovery.
- Business mobile `Docs/STORE.md` currently declares no Bluetooth use; changing Apple/Google health/Bluetooth store declarations is a human release blocker for app adoption.
- `kuxf.medical_devices` registration in `kiorly-contracts` is separate while `flags/catalogue.json` is claimed by another agent.
- Package `testing` entry (`@kiorly/medical-devices/testing`) exports `createBlePortFake` and byte-vector helpers for host tests and pack smoke.

Build and vendor pack (from repo root):

```sh
node packages/medical-devices/scripts/build.mjs
node packages/medical-devices/scripts/pack-vendor.mjs
npx jest src/__tests__/medical-devices --ci
```
