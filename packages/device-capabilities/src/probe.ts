import type { DeviceCapMessageKey } from "./errors";
import { emitCodeEvent, isPackageEnabled } from "./policy";
import type { CapabilityName, CapabilityProbePorts, CapabilityProbeResult, CapabilityProbePort, CapabilityStatus, DeviceCapCommonConfig } from "./types";

export const CAPABILITY_NAMES: readonly CapabilityName[] = Object.freeze([
  "clipboard_write", "haptics", "secure_storage", "biometrics", "camera", "nfc_reader", "barcode_scan", "push_apns_fcm", "push_hms", "bluetooth_le", "wallet_apple", "wallet_google", "wallet_huawei",
]);

export const isCapabilityName = (v: unknown): v is CapabilityName =>
  typeof v === "string" && (CAPABILITY_NAMES as readonly string[]).includes(v);

const capMessageKey = (s: CapabilityStatus): DeviceCapMessageKey =>
  s === "available" ? "devicecap.capability.available" : s === "unavailable" ? "devicecap.capability.unavailable" : "devicecap.capability.unknown";

const result = (name: unknown, status: CapabilityStatus, reason: string): CapabilityProbeResult => ({
  capability: typeof name === "string" ? name : "unknown",
  status,
  available: status === "available",
  reason,
  messageKey: capMessageKey(status),
});

export async function probeCapability(name: CapabilityName, ports: CapabilityProbePorts, cfg?: DeviceCapCommonConfig): Promise<CapabilityProbeResult> {
  if (!isCapabilityName(name)) {
    const r = result(name, "unknown", "unsupported_capability");
    emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
    return r;
  }
  if (!isPackageEnabled(cfg)) {
    const r = result(name, "unknown", "disabled");
    emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
    return r;
  }
  const table = (ports && typeof ports === "object" ? ports : {}) as Partial<Record<CapabilityName, CapabilityProbePort | undefined>>;
  const fn = table[name];
  if (typeof fn !== "function") {
    const r = result(name, "unknown", "adapter_missing");
    emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
    return r;
  }
  try {
    const raw = await fn();
    if (raw === true || raw === "available") {
      const r = result(name, "available", "probed_available");
      emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
      return r;
    }
    if (raw === false || raw === "unavailable") {
      const r = result(name, "unavailable", "probed_unavailable");
      emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
      return r;
    }
    if (raw === "unsupported") {
      const r = result(name, "unavailable", "unsupported");
      emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
      return r;
    }
    const r = result(name, "unknown", "unrecognized_result");
    emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
    return r;
  } catch {
    const r = result(name, "unknown", "probe_failed");
    emitCodeEvent(cfg?.onEvent, { type: "capability.probe", status: r.status, reason: r.reason });
    return r;
  }
}

export async function probeCapabilities(names: readonly CapabilityName[], ports: CapabilityProbePorts, cfg?: DeviceCapCommonConfig): Promise<CapabilityProbeResult[]> {
  const out: CapabilityProbeResult[] = [];
  for (const n of names) out.push(await probeCapability(n, ports, cfg));
  return out;
}
