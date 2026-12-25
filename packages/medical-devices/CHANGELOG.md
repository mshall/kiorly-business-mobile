# @kiorly/medical-devices changelog

## 0.1.0

- First pure TypeScript CAP-21 slice (KUXF-19): Bluetooth SIG GATT byte parsers for Glucose Measurement (`0x2A18`), Blood Pressure Measurement (`0x2A35`), Temperature Measurement (`0x2A1C`), PLX Spot-Check Measurement (`0x2A5E`) and Weight Measurement (`0x2A9D`).
- IEEE 11073-20601 SFLOAT (medfloat16) and 32-bit FLOAT decoders with official special-value tables (NaN, NRes, +Inf, -Inf, RFU) never coerced to finite numbers.
- Canonical unit normalisation aligned with `@kiorly/health-data` units (`mmol/L`, `mmHg`, `%`, `Cel`, `kg`), explicit nullable BP subfields, hard non-clinical `plausible` bounds, `assurance: "consumer_wellness"` and `confirmedByHuman: false` always.
- Injected `BlePort` contract and `createMedicalDevices` client (`pair`, `capture`, `unpair`, `pairedDeviceHash`) with fail-closed kill switch, permission-at-use flow, opaque handle held only in closure memory, caller-injected salted `hashHandle`, idempotency deduplication, clock skew recorded without correcting timestamps, bounded frame capture and stream cleanup.
- `testing` entry: fake `BlePort` and byte-vector helpers. No native BLE module, no network, no timers, no logging, no persistent storage.
