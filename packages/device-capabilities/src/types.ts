import type { DeviceCapMessageKey } from "./errors";
import type { ExplicitPasteGesture } from "./gesture";

export type DeviceCapabilitiesLocale = "ar" | "en" | "fr" | "es";

/** Diagnostic events carry only status/reason codes, never clipboard text, values, or content lengths. */
export interface DeviceCapEvent {
  type: "clipboard.copy" | "clipboard.paste" | "permission.query" | "permission.request" | "capability.probe";
  status: string;
  reason?: string;
}
export type DeviceCapEventSink = (event: DeviceCapEvent) => void;

export interface DeviceCapCommonConfig {
  isEnabled?: () => boolean;
  onEvent?: DeviceCapEventSink;
}

export interface ClipboardWritePort {
  write(text: string): Promise<boolean>;
}
export type ClipboardReader = () => Promise<string | null>;

export type PasteSchema =
  | { kind: "text"; minLength?: number; maxLength?: number; allowMultiline?: boolean; trim?: boolean }
  | { kind: "digits"; minLength?: number; maxLength?: number; exactLength?: number; allowSeparators?: boolean }
  | { kind: "code"; length: number; charset: "digits" | "alphanumeric" | "hex" };

export type PasteRejectReason = "too_short" | "too_long" | "invalid_characters" | "multiline_not_allowed" | "wrong_length";

export type PurePasteValidation = { status: "ok"; value: string } | { status: "rejected"; reason: PasteRejectReason };

export type CopyOutcome =
  | { status: "copied"; messageKey: "devicecap.copy.copied"; suggestedClearAfterMs?: number }
  | { status: "invalid" | "unsupported" | "failed" | "disabled"; reason: string; messageKey: DeviceCapMessageKey };

export type PasteOutcome =
  | { status: "ok"; value: string; messageKey: "devicecap.paste.ok" }
  | { status: "empty"; reason: string; messageKey: "devicecap.paste.empty" }
  | { status: "rejected"; reason: PasteRejectReason; messageKey: "devicecap.paste.rejected" }
  | { status: "refused"; reason: string; messageKey: "devicecap.paste.refused" }
  | { status: "failed"; reason: string; messageKey: "devicecap.paste.failed" };

export interface PasteRequest {
  /** Non-exported-brand token from createPasteGesture(); checked at compile time and runtime, single-use. */
  gesture: ExplicitPasteGesture;
  schema: PasteSchema;
  /** One-shot clipboard read function; passed per call and never stored by the package. */
  reader: ClipboardReader;
}

export type PermissionKind = "camera" | "microphone" | "photos" | "notifications" | "bluetooth" | "location" | "contacts";
export type PermissionState = "granted" | "denied" | "undetermined" | "restricted" | "unknown";
export type PermissionPortResult = string | { status: unknown; canAskAgain?: unknown };

export interface PermissionPort {
  query(): Promise<PermissionPortResult>;
  request?: () => Promise<PermissionPortResult>;
}

export interface PermissionBrokerPorts {
  permissions?: Partial<Record<PermissionKind, PermissionPort | undefined>>;
}

export type PermissionAction = "none" | "request" | "open_settings" | "unsupported";

export interface PermissionResult {
  permission: string;
  state: PermissionState;
  canRequest: boolean;
  canAskAgain: boolean | null;
  action: PermissionAction;
  reason: string;
  promptAttempted: boolean;
  messageKey: DeviceCapMessageKey;
}

export type CapabilityName =
  | "clipboard_write"
  | "haptics"
  | "secure_storage"
  | "biometrics"
  | "camera"
  | "nfc_reader"
  | "barcode_scan"
  | "push_apns_fcm"
  | "push_hms"
  | "bluetooth_le"
  | "wallet_apple"
  | "wallet_google"
  | "wallet_huawei";

export type CapabilityProbePort = () => unknown | Promise<unknown>;

export interface CapabilityProbePorts {
  camera?: CapabilityProbePort;
  haptics?: CapabilityProbePort;
  secure_storage?: CapabilityProbePort;
  biometrics?: CapabilityProbePort;
  nfc_reader?: CapabilityProbePort;
  barcode_scan?: CapabilityProbePort;
  clipboard_write?: CapabilityProbePort;
  push_apns_fcm?: CapabilityProbePort;
  push_hms?: CapabilityProbePort;
  bluetooth_le?: CapabilityProbePort;
  wallet_apple?: CapabilityProbePort;
  wallet_google?: CapabilityProbePort;
  wallet_huawei?: CapabilityProbePort;
}

export type CapabilityStatus = "available" | "unavailable" | "unknown";

export interface CapabilityProbeResult {
  capability: string;
  status: CapabilityStatus;
  available: boolean;
  reason: string;
  messageKey: DeviceCapMessageKey;
}
