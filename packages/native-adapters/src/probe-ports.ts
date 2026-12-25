import { hasCanAddBridge, makeProbePorts } from "./shared";
import type { WalletProbePortsMap } from "./types";

/** Builds device-capabilities probe ports for wallet probes only. NFC uses nfc_reader from its own adapter and is never touched here. */
export function createWalletCapabilityProbePorts(platform: string, bridge?: unknown): WalletProbePortsMap {
  const ok = hasCanAddBridge(bridge);
  const fn = ok ? () => bridge.canAddPasses() : undefined;
  if (platform === "ios") return makeProbePorts("wallet_apple", fn);
  if (platform === "android") return makeProbePorts("wallet_google", fn);
  if (platform === "huawei") return makeProbePorts("wallet_huawei");
  return makeProbePorts(null);
}
