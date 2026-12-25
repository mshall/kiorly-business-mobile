export type WalletPlatform = "ios" | "android" | "huawei" | "web" | "unknown";
export const WALLET_PLATFORMS: readonly WalletPlatform[] = ["ios", "android", "huawei", "web", "unknown"];
export type WalletProvider = "apple_wallet" | "google_wallet" | "huawei_wallet";
import type { WalletTemplateId } from "./vocabulary";
export type PassKind = WalletTemplateId;
export type WalletLocale = "ar" | "en" | "fr" | "es";

/**
 * The ONLY data a wallet pass may carry. A pass lives on the lock screen, in backups and in third-party clouds, so it holds an opaque handle and times, nothing else:
 * no name, no phone, no clinic or doctor, no specialty, no location, no free text. What the pass says to the user (a generic title) comes from the strings table, not from the draft.
 */
export interface PassDraft {
  kind: PassKind;
  /** Opaque server handle, also the barcode value. Never an identifier a person would recognise. */
  opaqueRef: string;
  /** Appointment only (epoch ms). */
  startsAt?: number;
  /** Epoch ms. The server voids the pass at this time. */
  expiresAt: number;
}

/** A pass signed by the server (a `.pkpass` reference, a Google Wallet save token or a Huawei pass token). Opaque to this package; never logged. */
export interface SignedPass { provider: WalletProvider; token: string }

export interface PassIssuer {
  /** Server side signing. The package never signs and holds no certificate or key. */
  issue(draft: PassDraft, provider: WalletProvider): Promise<SignedPass>;
}

/** Native ports, injected by the app. Absence of a port is reported as unsupported, never papered over. */
export interface WalletPorts {
  platform: () => WalletPlatform;
  /** `true` only when the wallet app and service are present and can accept a pass. */
  canAdd?: (provider: WalletProvider) => Promise<boolean | undefined>;
  /** Is a pass with this handle already in the wallet. `undefined` = cannot tell. */
  contains?: (provider: WalletProvider, opaqueRef: string) => Promise<boolean | undefined>;
  /** Shows the system add-pass sheet. Resolves `cancelled` when the user dismisses it. */
  add: (provider: WalletProvider, signed: SignedPass) => Promise<"added" | "cancelled">;
}

export type WalletEvent = { type: "wallet.add"; status: WalletStatus; provider?: WalletProvider; reason?: string };

export interface WalletConfig {
  isEnabled: boolean | null | undefined;
  ports: WalletPorts;
  issuer?: PassIssuer;
  now: () => number;
  /** Counters and diagnostics sink. Events carry codes only; a throwing sink is ignored. */
  onEvent?: (event: WalletEvent) => void;
}

export type WalletStatus = "added" | "already_added" | "cancelled" | "failed" | "unsupported" | "unavailable" | "disabled" | "invalid";
export type Fallback = "in_app_code";
