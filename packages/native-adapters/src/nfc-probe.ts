import type { CapabilityProbePort } from "./types";

export interface NfcProbePortsShape {
  nfc_reader?: CapabilityProbePort;
}

/** Probe ports for the single existing capability name `nfc_reader`. Never registers another probe name. */
export function createNfcCapabilityProbePorts(platform: string, bridge?: unknown, opts?: { readonly isEntitled?: boolean }): NfcProbePortsShape {
  const b = bridge !== null && typeof bridge === "object" ? (bridge as Record<string, unknown>) : null;
  const methodName = platform === "ios" ? "getReaderAvailability" : platform === "android" ? "getNfcState" : null;
  const fn = methodName && b && typeof b[methodName] === "function" ? (b[methodName] as () => Promise<unknown>).bind(b) : null;

  const port: CapabilityProbePort = async () => {
    if (platform === "ios" && opts?.isEntitled !== true) return "unsupported";
    if (!fn) return "unsupported";
    try {
      const state = await fn();
      if (state === "ready") return true;
      if (state === "off") return false;
      return "unsupported";
    } catch {
      return "unsupported";
    }
  };
  return { nfc_reader: port };
}
