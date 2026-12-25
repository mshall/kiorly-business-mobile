import {
  MEDICAL_DEVICES_FLAG_KEY,
  createMedicalDevices,
  isMedicalDevicesEnabled,
  type BlePort,
  type DeviceKind,
} from "../../../packages/medical-devices/src";
import { bytesOf, createBlePortFake, sfloatLe, u16le } from "../../../packages/medical-devices/src/testing";

const HANDLE = "opaque-handle-SENTINEL-9f8e7d6c";
const MAC = "AA:BB:CC:DD:EE:FF";

function fakeSaltedHash(handle: string): string {
  let h = 2166136261;
  for (let i = 0; i < handle.length; i += 1) h = Math.imul(h ^ handle.charCodeAt(i), 16777619) >>> 0;
  return `salt-hash-${h.toString(16)}`;
}

function glFrame(seq: number): Uint8Array {
  return bytesOf(0x02, u16le(seq), [0xea, 0x07, 12, 25, 8, 30, 0], sfloatLe(100, -5), 0x11);
}

describe("CAP-21 createMedicalDevices BlePort client contract", () => {
  it("flag default ON helper and exported key", () => {
    expect(MEDICAL_DEVICES_FLAG_KEY).toBe("kuxf.medical_devices");
    expect(isMedicalDevicesEnabled(undefined)).toBe(true);
    expect(isMedicalDevicesEnabled(true)).toBe(true);
    expect(isMedicalDevicesEnabled(false)).toBe(false);
  });

  it("pair + capture happy path: raw handle only reaches port, never any package output", async () => {
    const fake = createBlePortFake({ devices: [{ handle: HANDLE, name: "Some Device" }], measurements: { glucose: [glFrame(1), glFrame(1), glFrame(2)] } });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => false, hashHandle: fakeSaltedHash, nowMs: () => Date.UTC(2026, 11, 25, 8, 31, 0) });
    const p = await client.pair("glucose");
    expect(p.status).toBe("paired");
    expect(fake.spies.scanFilters).toEqual([{ serviceUuids: ["00001808-0000-1000-8000-00805f9b34fb"], timeoutMs: 10000 }]);

    const c = await client.capture("glucose");
    expect(c.status).toBe("captured");
    if (c.status !== "captured") return;
    expect(c.readings.length).toBe(2);
    expect(c.skippedDuplicate).toBe(1);
    expect(c.deviceHandleHash).toBe(fakeSaltedHash(HANDLE));
    expect(fake.spies.readHandles).toEqual([HANDLE]);

    const serialised = JSON.stringify({ p, c, ph: client.pairedDeviceHash("glucose") });
    expect(serialised).not.toContain(HANDLE);
    expect(serialised).not.toContain("9f8e7d6c");
    expect(client.pairedDeviceHash("glucose")).toBe(fakeSaltedHash(HANDLE));
    client.unpair("glucose");
    expect(client.pairedDeviceHash("glucose")).toBeNull();
    expect(await client.capture("glucose")).toEqual({ status: "not_paired", kind: "glucose" });
  });

  it("sentinel: native scan errors carrying handle/MAC never leak into PairResult", async () => {
    const fake = createBlePortFake({ throwOnScan: true });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    const p = await client.pair("glucose");
    expect(p).toEqual({ status: "failed", kind: "glucose", stage: "scan" });
    const s = JSON.stringify(p);
    expect(s).not.toContain(MAC);
    expect(s).not.toContain("handle");
  });

  it("pair closes scan iterator early after first matching device", async () => {
    const fake = createBlePortFake({ devices: [{ handle: HANDLE }, { handle: "second-device-handle" }] });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    await client.pair("glucose");
    expect(fake.spies.scansClosedEarly).toBe(1);
  });

  it("pair not_found and unsupported availability states map cleanly", async () => {
    const empty = createMedicalDevices({ ble: createBlePortFake().port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    expect(await empty.pair("glucose")).toEqual({ status: "not_found", kind: "glucose" });

    const noPort = createMedicalDevices({ killSwitch: () => false, hashHandle: fakeSaltedHash });
    expect(await noPort.pair("glucose")).toEqual({ status: "unsupported", reason: "no_native_port" });

    for (const [avail, reason] of [["off", "bluetooth_off"], ["unsupported", "platform"]] as const) {
      const f = createBlePortFake({ availability: avail });
      const c = createMedicalDevices({ ble: f.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
      expect(await c.pair("glucose")).toEqual({ status: "unsupported", reason });
      expect(f.spies.scanFilters.length).toBe(0);
    }
    expect(await noPort.pair("bogus" as DeviceKind)).toEqual({ status: "unsupported", reason: "device_not_supported" });
  });

  it("permission requested at moment of use: denial returns permission_denied; grant proceeds", async () => {
    const deniedFake = createBlePortFake({ availability: "unauthorized", permissionResult: "denied" });
    const denied = createMedicalDevices({ ble: deniedFake.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    expect(await denied.pair("glucose")).toEqual({ status: "unsupported", reason: "permission_denied" });
    expect(deniedFake.spies.permissionCalls).toBe(1);
    expect(deniedFake.spies.scanFilters.length).toBe(0);

    const grantedFake = createBlePortFake({ availability: "unauthorized", afterPermissionAvailability: "available", permissionResult: "granted", devices: [{ handle: HANDLE }] });
    const granted = createMedicalDevices({ ble: grantedFake.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    expect((await granted.pair("glucose")).status).toBe("paired");
    expect(grantedFake.spies.permissionCalls).toBe(1);
  });

  it("kill switch OFF gates every call, fail-closed on throw, never starts scan/read", async () => {
    const fake = createBlePortFake({ devices: [{ handle: HANDLE }], measurements: { glucose: [glFrame(1)] } });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => true, hashHandle: fakeSaltedHash });
    expect(await client.pair("glucose")).toEqual({ status: "unsupported", reason: "kill_switch" });
    expect(await client.capture("glucose")).toEqual({ status: "unsupported", reason: "kill_switch" });
    expect(fake.spies.scanFilters.length).toBe(0);

    const throwing = createMedicalDevices({
      ble: fake.port,
      killSwitch: () => { throw new Error("flag store down"); },
      hashHandle: fakeSaltedHash,
    });
    expect(await throwing.pair("glucose")).toEqual({ status: "unsupported", reason: "kill_switch" });
  });

  it("kill switch engaged mid-stream discards batch and returns unsupported/kill_switch", async () => {
    let killed = false;
    const inner = createBlePortFake({ devices: [{ handle: HANDLE }] });
    const ble: BlePort = {
      ...inner.port,
      readMeasurements() {
        return {
          [Symbol.asyncIterator]() {
            let sent = 0;
            return {
              async next() {
                sent += 1;
                if (sent === 1) return { done: false as const, value: glFrame(1) };
                killed = true;
                return { done: false as const, value: glFrame(2) };
              },
              async return() {
                return { done: true as const, value: undefined };
              },
            };
          },
        };
      },
    };
    const client = createMedicalDevices({ ble, killSwitch: () => killed, hashHandle: fakeSaltedHash });
    await client.pair("glucose");
    const c = await client.capture("glucose");
    expect(c).toEqual({ status: "unsupported", reason: "kill_switch" });
    expect(JSON.stringify(c)).not.toContain("readings");
  });

  it("mid-stream disconnect returns interrupted with partial valid readings and no leaked error text", async () => {
    const fake = createBlePortFake({
      devices: [{ handle: HANDLE }],
      measurements: { glucose: [glFrame(10), glFrame(11), glFrame(12)] },
      failReadAfterFrames: 2,
    });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    await client.pair("glucose");
    const c = await client.capture("glucose");
    expect(c.status).toBe("interrupted");
    if (c.status !== "interrupted") return;
    expect(c.readings.length).toBe(2);
    expect(JSON.stringify(c)).not.toContain(HANDLE);
    expect(JSON.stringify(c)).not.toContain("link lost");
  });

  it("malformed and special frames are counted, never silently dropped or returned as values", async () => {
    const special = bytesOf(0x02, u16le(5), [0xea, 0x07, 12, 25, 8, 30, 0], u16le(0x07ff), 0x11);
    const malformed = bytesOf(0x02, 1, 2);
    const fake = createBlePortFake({ devices: [{ handle: HANDLE }], measurements: { glucose: [glFrame(1), special, malformed] } });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => false, hashHandle: fakeSaltedHash });
    await client.pair("glucose");
    const c = await client.capture("glucose");
    if (c.status !== "captured") throw new Error("expected captured");
    expect(c.readings.length).toBe(1);
    expect(c.skippedSpecial).toBe(1);
    expect(c.skippedMalformed).toBe(1);
  });

  it("maxFramesPerCapture bounds consumption and closes stream early", async () => {
    const fake = createBlePortFake({ devices: [{ handle: HANDLE }], measurements: { glucose: [glFrame(1), glFrame(2), glFrame(3), glFrame(4)] } });
    const client = createMedicalDevices({ ble: fake.port, killSwitch: () => false, hashHandle: fakeSaltedHash, maxFramesPerCapture: 2 });
    await client.pair("glucose");
    const c = await client.capture("glucose");
    if (c.status !== "captured") throw new Error("expected captured");
    expect(c.readings.length).toBe(2);
    expect(fake.spies.streamsClosedEarly).toBe(1);
  });
});
