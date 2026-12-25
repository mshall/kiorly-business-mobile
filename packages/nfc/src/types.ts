export type NfcPlatform = "ios" | "android" | "harmonyos" | "web" | "unknown";
export type NfcLocale = "ar" | "en" | "fr" | "es";
export type NfcPurpose = "link" | "clinical_identity";
export type NfcAvailability = "ready" | "off" | "no_hardware" | "not_entitled";
export type NfcFallback = "manual_entry";

/** What the package can and cannot do. Writing tags, card emulation and reading a tag UID are not built and not offered. */
export const NFC_CAPABILITIES = Object.freeze({ read: true, write: false, cardEmulation: false });

/** One NDEF record as the native port decodes it. `type` is the decoded type string ("U", "T" or a MIME type). */
export interface RawRecord { tnf: number; type: string; payload: Uint8Array }
export type ScanOutcome = { kind: "tag"; records: RawRecord[] } | { kind: "cancelled" } | { kind: "timeout" };

/** Native ports, injected by the app. Absence of a port is reported as unsupported, never papered over. */
export interface NfcPorts {
  platform: () => NfcPlatform;
  /** Hardware, setting and entitlement state. `undefined` = cannot tell. */
  availability?: () => Promise<NfcAvailability | undefined>;
  /** Runs one read session (iOS allows only one at a time). Resolves when a tag was read, the user cancelled or the time ran out. */
  scan?: (options: { timeoutMs: number }) => Promise<ScanOutcome>;
  cancel?: () => void;
}

export interface IdentityPort {
  /** The shared identity port: maps an opaque tag handle to an opaque identity reference, or `null` when unknown. The tag never carries a person's data. */
  resolve(handle: string): Promise<string | null>;
}

export type NfcStatus = "read" | "resolved" | "cancelled" | "timeout" | "invalid_tag" | "failed" | "unsupported" | "unavailable" | "disabled" | "unknown_identity";
export type NfcEvent = { type: "nfc.read"; status: NfcStatus; reason?: string };

export interface NfcConfig {
  isEnabled: boolean | null | undefined;
  ports: NfcPorts;
  /** The app's deep-links resolver: a link from a URI record to an opaque handle, or `null` for anything that is not a Kiorly tag link. The package builds no URL. */
  linkToHandle?: (url: string) => string | null;
  identity?: IdentityPort;
  /** Counters and diagnostics sink. Events carry codes only; a throwing sink is ignored. */
  onEvent?: (event: NfcEvent) => void;
}
