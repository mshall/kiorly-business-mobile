import { buildIdempotencyKey } from "./idempotency";
import { normalise } from "./normalise";
import { parseMeasurement } from "./parse";
import { DEFAULT_MAX_FRAMES_PER_CAPTURE, DEFAULT_SCAN_TIMEOUT_MS, SERVICE_UUID_128 } from "./spec-constants";
import {
  DEVICE_KINDS,
  unsupported,
  type BlePort,
  type CaptureResult,
  type DeviceKind,
  type MedicalDevicesClient,
  type MedicalDevicesConfig,
  type PairResult,
  type Reading,
  type Unsupported,
} from "./types";

interface Session {
  readonly handle: string;
  readonly hash: string;
}

function isKind(kind: DeviceKind): boolean {
  return (DEVICE_KINDS as readonly string[]).includes(kind as string);
}

function positiveIntOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

export function createMedicalDevices(config: MedicalDevicesConfig): MedicalDevicesClient {
  const sessions = new Map<DeviceKind, Session>();

  const killed = (): boolean => {
    try {
      return config.killSwitch() === true;
    } catch {
      return true;
    }
  };

  const nowSafe = (): number | undefined => {
    if (typeof config.nowMs !== "function") return undefined;
    try {
      const n = config.nowMs();
      return typeof n === "number" && Number.isFinite(n) ? n : undefined;
    } catch {
      return undefined;
    }
  };

  const hashSafe = (handle: string): string | null => {
    try {
      const h = config.hashHandle(handle);
      return typeof h === "string" && h.length > 0 ? h : null;
    } catch {
      return null;
    }
  };

  const gate = async (kind: DeviceKind): Promise<Unsupported | null> => {
    if (killed()) return unsupported("kill_switch");
    if (!isKind(kind)) return unsupported("device_not_supported");
    const ble = config.ble;
    if (!ble) return unsupported("no_native_port");

    let avail: "available" | "off" | "unauthorized" | "unsupported";
    try {
      avail = await ble.availability();
    } catch {
      return unsupported("platform");
    }
    if (avail === "unsupported") return unsupported("platform");
    if (avail === "off") return unsupported("bluetooth_off");
    if (avail === "unauthorized") {
      let perm: "granted" | "denied";
      try {
        perm = await ble.requestPermission();
      } catch {
        return unsupported("permission_denied");
      }
      if (perm !== "granted") return unsupported("permission_denied");
      try {
        avail = await ble.availability();
      } catch {
        return unsupported("platform");
      }
      if (avail === "off") return unsupported("bluetooth_off");
      if (avail !== "available") return unsupported("permission_denied");
    }
    if (killed()) return unsupported("kill_switch");
    return null;
  };

  return {
    async pair(kind: DeviceKind): Promise<PairResult | Unsupported> {
      const g = await gate(kind);
      if (g) return g;
      const ble = config.ble as BlePort;
      const timeoutMs = positiveIntOr(config.scanTimeoutMs, DEFAULT_SCAN_TIMEOUT_MS);

      let found: { handle: string } | null = null;
      try {
        const iterable = ble.scan({ serviceUuids: [SERVICE_UUID_128[kind]], timeoutMs });
        const it = iterable[Symbol.asyncIterator]();
        try {
          for (;;) {
            const step = await it.next();
            if (step.done) break;
            const dev = step.value;
            if (dev && typeof dev.handle === "string" && dev.handle.length > 0) {
              found = { handle: dev.handle };
              break;
            }
          }
        } finally {
          if (typeof it.return === "function") {
            try {
              await it.return();
            } catch {
              // best-effort iterator cleanup
            }
          }
        }
      } catch {
        if (killed()) return unsupported("kill_switch");
        return Object.freeze({ status: "failed", kind, stage: "scan" });
      }

      if (killed()) return unsupported("kill_switch");
      if (!found) return Object.freeze({ status: "not_found", kind });
      const hash = hashSafe(found.handle);
      if (hash === null) return Object.freeze({ status: "failed", kind, stage: "scan" });
      sessions.set(kind, { handle: found.handle, hash });
      return Object.freeze({ status: "paired", kind, deviceHandleHash: hash });
    },

    async capture(kind: DeviceKind): Promise<CaptureResult | Unsupported> {
      const g = await gate(kind);
      if (g) return g;
      const sess = sessions.get(kind);
      if (!sess) return Object.freeze({ status: "not_paired", kind });
      const ble = config.ble as BlePort;
      const maxFrames = positiveIntOr(config.maxFramesPerCapture, DEFAULT_MAX_FRAMES_PER_CAPTURE);

      const readings: Reading[] = [];
      const seen = new Set<string>();
      let skippedMalformed = 0;
      let skippedSpecial = 0;
      let skippedDuplicate = 0;
      let interrupted = false;

      try {
        const iterable = ble.readMeasurements(sess.handle, kind);
        const it = iterable[Symbol.asyncIterator]();
        try {
          let count = 0;
          while (count < maxFrames) {
            if (killed()) return unsupported("kill_switch");
            const step = await it.next();
            if (killed()) return unsupported("kill_switch");
            if (step.done) break;
            count += 1;
            const raw = step.value;
            if (!(raw instanceof Uint8Array)) {
              skippedMalformed += 1;
              continue;
            }
            const parsed = parseMeasurement(kind, raw);
            if (parsed.status === "malformed") {
              skippedMalformed += 1;
              continue;
            }
            if (parsed.status === "special") {
              skippedSpecial += 1;
              continue;
            }
            const reading = normalise(parsed.reading, nowSafe());
            const key = buildIdempotencyKey(sess.hash, reading.sequenceNumber, reading.takenAt);
            if (seen.has(key)) {
              skippedDuplicate += 1;
              continue;
            }
            seen.add(key);
            readings.push(reading);
          }
        } finally {
          if (typeof it.return === "function") {
            try {
              await it.return();
            } catch {
              // best-effort stream cleanup
            }
          }
        }
      } catch {
        interrupted = true;
      }

      if (killed()) return unsupported("kill_switch");
      return Object.freeze({
        status: interrupted ? "interrupted" : "captured",
        kind,
        deviceHandleHash: sess.hash,
        readings: Object.freeze([...readings]),
        skippedMalformed,
        skippedSpecial,
        skippedDuplicate,
      });
    },

    unpair(kind?: DeviceKind): void {
      if (kind === undefined) sessions.clear();
      else sessions.delete(kind);
    },

    pairedDeviceHash(kind: DeviceKind): string | null {
      return sessions.get(kind)?.hash ?? null;
    },
  };
}
