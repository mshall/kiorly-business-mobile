import type { BridgeOps, CapabilityProbePort, WalletPortsShape, WalletProbePortsMap } from "./types";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function hasCanAddBridge(b: unknown): b is { canAddPasses(): Promise<boolean> } {
  return isObject(b) && typeof b.canAddPasses === "function";
}

const cleanFailure = (code: string): Error => new Error(code);

export function makeWalletPorts(
  platform: "ios" | "android",
  expectedProvider: "apple_wallet" | "google_wallet",
  bridge: BridgeOps | null,
  usable: boolean,
): WalletPortsShape {
  const add = async (provider: string, signed: { provider: string; token: string }): Promise<"added" | "cancelled"> => {
    if (!usable || !bridge) throw cleanFailure("native_wallet_no_port");
    if (provider !== expectedProvider || !signed || signed.provider !== provider || typeof signed.token !== "string" || signed.token.length === 0) {
      throw cleanFailure("native_wallet_refused");
    }
    let outcome: unknown;
    try {
      outcome = await bridge.present(signed.token);
    } catch {
      throw cleanFailure("native_wallet_failed");
    }
    if (outcome === "added") return "added";
    if (outcome === "cancelled") return "cancelled";
    throw cleanFailure("native_wallet_bad_outcome");
  };

  if (!usable || !bridge) {
    return {
      platform: () => platform,
      add,
    };
  }

  return {
    platform: () => platform,
    canAdd: async (provider) => {
      if (provider !== expectedProvider) return false;
      try {
        const r = await bridge.canAdd();
        return r === true ? true : r === false ? false : undefined;
      } catch {
        return undefined;
      }
    },
    contains: async (provider, opaqueRef) => {
      if (provider !== expectedProvider || typeof opaqueRef !== "string" || opaqueRef.length === 0) return undefined;
      try {
        const r = await bridge.contains(opaqueRef);
        return r === true || r === false ? r : undefined;
      } catch {
        return undefined;
      }
    },
    add,
  };
}

export function makeProbePorts(key: keyof WalletProbePortsMap | null, canAddFn?: () => Promise<unknown>): WalletProbePortsMap {
  if (!key) return {};
  const port: CapabilityProbePort = async () => {
    if (!canAddFn) return "unsupported";
    try {
      const r = await canAddFn();
      if (r === true) return true;
      if (r === false) return false;
      return "unsupported";
    } catch {
      throw cleanFailure("probe_failed");
    }
  };
  return { [key]: port } as WalletProbePortsMap;
}
