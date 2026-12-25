import type { BlePort, DeviceKind, DiscoveredDevice } from "./types";

export function packSfloat(mantissa: number, exponent: number): number {
  return (((exponent & 0x0f) << 12) | (mantissa & 0x0fff)) >>> 0;
}

export function packFloat32(mantissa: number, exponent: number): number {
  return (((exponent & 0xff) << 24) | (mantissa & 0x00ffffff)) >>> 0;
}

export function bytesOf(...parts: Array<number | ArrayLike<number>>): Uint8Array {
  const flat: number[] = [];
  for (const p of parts) {
    if (typeof p === "number") flat.push(p & 0xff);
    else for (let i = 0; i < p.length; i += 1) flat.push((p[i] ?? 0) & 0xff);
  }
  return new Uint8Array(flat);
}

export function u16le(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff];
}

export function i16le(v: number): number[] {
  return u16le(v & 0xffff);
}

export function u24le(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff];
}

export function u32le(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

export function sfloatLe(mantissa: number, exponent: number): number[] {
  return u16le(packSfloat(mantissa, exponent));
}

export function float32Le(mantissa: number, exponent: number): number[] {
  return u32le(packFloat32(mantissa, exponent));
}

export function dateTimeBytes(parts: {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
}): Uint8Array {
  return bytesOf(u16le(parts.year), parts.month, parts.day, parts.hours, parts.minutes, parts.seconds);
}

export interface FakeBlePortOptions {
  readonly availability?: "available" | "off" | "unauthorized" | "unsupported";
  readonly afterPermissionAvailability?: "available" | "off" | "unauthorized" | "unsupported";
  readonly permissionResult?: "granted" | "denied";
  readonly devices?: readonly DiscoveredDevice[];
  readonly measurements?: Partial<Record<DeviceKind, readonly Uint8Array[]>>;
  readonly failReadAfterFrames?: number | null;
  readonly throwOnScan?: boolean;
}

export function createBlePortFake(opts: FakeBlePortOptions = {}) {
  let availability = opts.availability ?? "available";
  let afterPermissionAvailability = opts.afterPermissionAvailability ?? availability;
  let permissionResult = opts.permissionResult ?? "granted";
  let devices = opts.devices ?? [];
  let measurements = opts.measurements ?? {};
  let failAfter = opts.failReadAfterFrames ?? null;
  let throwOnScan = opts.throwOnScan ?? false;

  const spies = {
    availabilityCalls: 0,
    permissionCalls: 0,
    scanFilters: [] as Array<{ serviceUuids: string[]; timeoutMs: number }>,
    scansClosedEarly: 0,
    readHandles: [] as string[],
    readKinds: [] as DeviceKind[],
    streamsClosedEarly: 0,
  };

  const port: BlePort = {
    async availability() {
      spies.availabilityCalls += 1;
      return availability;
    },
    async requestPermission() {
      spies.permissionCalls += 1;
      availability = afterPermissionAvailability;
      return permissionResult;
    },
    async *scan(filter) {
      spies.scanFilters.push({ serviceUuids: [...filter.serviceUuids], timeoutMs: filter.timeoutMs });
      let idx = 0;
      let finishedOrThrew = false;
      try {
        if (throwOnScan) throw new Error("native scan failure containing sensitive handle AA:BB:CC:DD:EE:FF");
        while (idx < devices.length) {
          const item = devices[idx] as DiscoveredDevice;
          idx += 1;
          yield item;
        }
        finishedOrThrew = true;
      } catch (err) {
        finishedOrThrew = true;
        throw err;
      } finally {
        if (!finishedOrThrew && idx < devices.length) spies.scansClosedEarly += 1;
      }
    },
    async *readMeasurements(deviceHandle, kind) {
      spies.readHandles.push(deviceHandle);
      spies.readKinds.push(kind);
      const frames = measurements[kind] ?? [];
      let i = 0;
      let finishedOrThrew = false;
      try {
        while (i < frames.length) {
          if (failAfter !== null && i >= failAfter) {
            throw new Error(`BLE GATT link lost for handle ${deviceHandle}`);
          }
          const frame = frames[i] as Uint8Array;
          i += 1;
          yield frame;
        }
        finishedOrThrew = true;
      } catch (err) {
        finishedOrThrew = true;
        throw err;
      } finally {
        if (!finishedOrThrew && i < frames.length) spies.streamsClosedEarly += 1;
      }
    },
  };

  return {
    port,
    spies,
    setAvailability(next: "available" | "off" | "unauthorized" | "unsupported", afterPermission?: "available" | "off" | "unauthorized" | "unsupported") {
      availability = next;
      afterPermissionAvailability = afterPermission ?? next;
    },
    setPermissionResult(next: "granted" | "denied") {
      permissionResult = next;
    },
    setDevices(next: readonly DiscoveredDevice[]) {
      devices = next;
    },
    setMeasurements(next: Partial<Record<DeviceKind, readonly Uint8Array[]>>) {
      measurements = next;
    },
    setFailAfterFrames(next: number | null) {
      failAfter = next;
    },
    setThrowOnScan(next: boolean) {
      throwOnScan = next;
    },
  };
}
