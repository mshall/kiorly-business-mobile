import { isWalletEnabled } from "./flag";
import type { WalletConfig, WalletPlatform, WalletProvider } from "./types";

export const providerFor = (platform: WalletPlatform): WalletProvider | null =>
  platform === "ios" ? "apple_wallet" : platform === "android" ? "google_wallet" : platform === "huawei" ? "huawei_wallet" : null;

export type WalletAvailability =
  | { status: "disabled" }
  | { status: "unsupported"; reason: "PLATFORM" | "NO_ISSUER" | "NO_NATIVE_PORT" }
  | { status: "unavailable"; provider: WalletProvider; reason: "WALLET_NOT_READY" }
  | { status: "available"; provider: WalletProvider };

/** What can this device do right now. Support is never assumed: no platform, issuer or native port means `unsupported`; only an explicit `true` from the native port means `available`. */
export async function probeWallet(config: WalletConfig): Promise<WalletAvailability> {
  if (!isWalletEnabled(config.isEnabled)) return { status: "disabled" };
  let platform: WalletPlatform = "unknown";
  try { platform = config.ports.platform(); } catch { platform = "unknown"; }
  const provider = providerFor(platform);
  if (!provider) return { status: "unsupported", reason: "PLATFORM" };
  if (!config.issuer) return { status: "unsupported", reason: "NO_ISSUER" };
  const canAdd = config.ports.canAdd;
  if (!canAdd) return { status: "unsupported", reason: "NO_NATIVE_PORT" };
  let ready: boolean | undefined;
  try { ready = await canAdd(provider); } catch { ready = undefined; }
  return ready === true ? { status: "available", provider } : { status: "unavailable", provider, reason: "WALLET_NOT_READY" };
}
