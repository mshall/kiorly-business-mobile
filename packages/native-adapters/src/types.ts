export type WalletProvider = "apple_wallet" | "google_wallet" | "huawei_wallet";

export interface SignedPass {
  readonly provider: WalletProvider;
  readonly token: string;
}

export type WalletPlatformName = "ios" | "android" | "huawei" | "web" | "unknown";

/** Structural match of @kiorly/wallet WalletPorts (kept local so this package has zero runtime dependencies). */
export interface WalletPortsShape {
  platform: () => WalletPlatformName;
  canAdd?: (provider: WalletProvider) => Promise<boolean | undefined>;
  contains?: (provider: WalletProvider, opaqueRef: string) => Promise<boolean | undefined>;
  add: (provider: WalletProvider, signed: SignedPass) => Promise<"added" | "cancelled">;
}

export type CapabilityProbePort = () => unknown | Promise<unknown>;

export interface WalletProbePortsMap {
  wallet_apple?: CapabilityProbePort;
  wallet_google?: CapabilityProbePort;
  wallet_huawei?: CapabilityProbePort;
}

export interface CanAddBridge {
  canAddPasses(): Promise<boolean>;
}

export interface BridgeOps {
  readonly canAdd: () => Promise<unknown>;
  readonly contains: (opaqueRef: string) => Promise<unknown>;
  readonly present: (token: string) => Promise<unknown>;
}
