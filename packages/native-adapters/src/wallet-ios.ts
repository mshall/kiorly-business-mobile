import { hasCanAddBridge, makeWalletPorts } from "./shared";
import type { WalletPortsShape } from "./types";

/** PassKit bridge supplied by the app's thin native module. The package never builds or signs pass files. */
export interface WalletIosNativeBridge {
  /** PKPassLibrary availability: true only when PassKit can accept a pass on this device. */
  canAddPasses(): Promise<boolean>;
  /** PKPassLibrary lookup by opaque reference; returns boolean. */
  containsPass(passRef: string): Promise<boolean>;
  /** Presents PKAddPassesViewController; resolves "added" only from the OS user-added callback, "cancelled" from didCancel; rejects on presentation error. */
  presentAddPassSheet(signedToken: string): Promise<"added" | "cancelled">;
}

function isUsableIosBridge(b: unknown): b is WalletIosNativeBridge {
  return hasCanAddBridge(b) && typeof (b as Record<string, unknown>).containsPass === "function" && typeof (b as Record<string, unknown>).presentAddPassSheet === "function";
}

export function createWalletIosPorts(bridge?: WalletIosNativeBridge | null): WalletPortsShape {
  const usable = isUsableIosBridge(bridge);
  const ops = usable
    ? {
        canAdd: () => bridge.canAddPasses(),
        contains: (ref: string) => bridge.containsPass(ref),
        present: (token: string) => bridge.presentAddPassSheet(token),
      }
    : null;
  return makeWalletPorts("ios", "apple_wallet", ops, usable);
}
