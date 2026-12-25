import type { NfcPortsShape } from "./nfc-shared";

export const HUAWEI_NFC_ADAPTER_STATUS = Object.freeze({
  status: "UNSUPPORTED",
  evidence: "UNVERIFIED",
  readAvailable: false,
} as const);

/** Explicit UNSUPPORTED Huawei NFC ports (WN-07). platform harmonyos makes nfc probeNfc return unsupported PLATFORM immediately. */
export function createNfcHuaweiPorts(): NfcPortsShape {
  return {
    platform: () => "harmonyos",
  };
}
