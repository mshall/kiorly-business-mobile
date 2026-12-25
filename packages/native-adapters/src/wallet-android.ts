import { hasCanAddBridge, makeWalletPorts } from "./shared";
import type { WalletPortsShape } from "./types";

/** Google Wallet Android bridge supplied by the app's thin native module. Save flow only; no payment NFC. */
export interface WalletAndroidNativeBridge {
  /** Google Wallet save availability on this device; true only when the native client confirms ready. */
  canAddPasses(): Promise<boolean>;
  /** Known/local pass presence by opaque reference. */
  containsPass(passRef: string): Promise<boolean>;
  /** Launches the Google Wallet save dialog; resolves "added" only on OS RESULT_OK and "cancelled" on user cancellation. */
  savePassToWallet(signedToken: string): Promise<"added" | "cancelled">;
}

function isUsableAndroidBridge(b: unknown): b is WalletAndroidNativeBridge {
  return hasCanAddBridge(b) && typeof (b as Record<string, unknown>).containsPass === "function" && typeof (b as Record<string, unknown>).savePassToWallet === "function";
}

export function createWalletAndroidPorts(bridge?: WalletAndroidNativeBridge | null): WalletPortsShape {
  const usable = isUsableAndroidBridge(bridge);
  const ops = usable
    ? {
        canAdd: () => bridge.canAddPasses(),
        contains: (ref: string) => bridge.containsPass(ref),
        present: (token: string) => bridge.savePassToWallet(token),
      }
    : null;
  return makeWalletPorts("android", "google_wallet", ops, usable);
}
