import { makeNfcPorts } from "./nfc-shared";
import type { NfcPortsShape, NfcStateName } from "./nfc-shared";

export const NFC_ANDROID_MANIFEST_PERMISSION = "android.permission.NFC" as const;

export const NFC_ANDROID_PLATFORM_FACTS = Object.freeze({
  manifestPermission: NFC_ANDROID_MANIFEST_PERMISSION,
  discoveryFilter: "NDEF",
  firstIntentNoticeAndroid16: "UNVERIFIED",
} as const);

export interface NfcAndroidNativeBridge {
  /** NfcAdapter hardware and radio state; not_entitled when runtime permission/allowlist blocks reading. */
  getNfcState(): Promise<NfcStateName>;
  /** Starts a foreground/reader-mode NDEF session (discovery filter NDEF only; never APDU/payment or tag write). */
  startNdefSession(options: { timeoutMs: number; discovery: "NDEF" }): Promise<unknown>;
  cancelSession(): unknown;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function hasAndroidNfcBridge(b: unknown): b is NfcAndroidNativeBridge {
  return isObj(b) && typeof b.getNfcState === "function" && typeof b.startNdefSession === "function";
}

export function createNfcAndroidPorts(bridge?: NfcAndroidNativeBridge | null): NfcPortsShape {
  if (!hasAndroidNfcBridge(bridge)) return makeNfcPorts({ platform: "android", getState: null, startSession: null, cancelSession: null });
  return makeNfcPorts({
    platform: "android",
    getState: () => bridge.getNfcState(),
    startSession: ({ timeoutMs, discovery }) => bridge.startNdefSession({ timeoutMs, discovery }),
    cancelSession: typeof bridge.cancelSession === "function" ? () => bridge.cancelSession() : null,
  });
}
