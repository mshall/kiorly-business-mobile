import type { WalletPortsShape } from "./types";

export const HUAWEI_WALLET_ADAPTER_STATUS = Object.freeze({
  status: "UNSUPPORTED",
  evidence: "UNVERIFIED",
  issueSupported: false,
  updateSupported: false,
  revokeSupported: false,
  googleMobileServicesPath: false,
} as const);

/** Explicit UNSUPPORTED Huawei wallet ports (WN-07). canAdd is omitted so wallet probe returns NO_NATIVE_PORT unsupported. */
export function createWalletHuaweiPorts(): WalletPortsShape {
  return {
    platform: () => "huawei",
    add: async () => {
      throw new Error("wallet_huawei_unsupported");
    },
  };
}
