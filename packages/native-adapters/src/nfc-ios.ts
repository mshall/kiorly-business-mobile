import { makeNfcPorts } from "./nfc-shared";
import type { NfcPortsShape, NfcStateName } from "./nfc-shared";

export const NFC_IOS_INFO_PLIST_USAGE_KEY = "NFCReaderUsageDescription" as const;

/** User-facing Info.plist purpose strings (ar/en). Read-only opaque-handle wording per design sections 8 and 14. */
export const NFC_IOS_USAGE_DESCRIPTION = Object.freeze({
  en: "Reads a Kiorly NFC tag that holds a single opaque reference so the linked item can be opened after you sign in. Reading starts only when you tap Scan.",
  ar: "يقرأ هذا التطبيق بطاقة NFC من Kiorly تحتوي على معرف مرجعي مبهم واحد لفتح العنصر المرتبط بعد تسجيل دخولك. تبدأ القراءة فقط عند الضغط على زر المسح.",
});

export interface NfcIosNativeBridge {
  /** Core NFC reader availability state from the native module (hardware and session capability). */
  getReaderAvailability(): Promise<NfcStateName>;
  /** Runs one NFCNDEFReaderSession; resolves tag/cancelled/timeout and never exposes tag UID through adapter output. */
  startNdefReadSession(options: { timeoutMs: number }): Promise<unknown>;
  /** Invalidates the active NFCNDEFReaderSession. */
  cancelSession(): unknown;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function hasIosNfcBridge(b: unknown): b is NfcIosNativeBridge {
  return isObj(b) && typeof b.getReaderAvailability === "function" && typeof b.startNdefReadSession === "function";
}

export function createNfcIosPorts(bridge?: NfcIosNativeBridge | null, opts?: { readonly isEntitled?: boolean }): NfcPortsShape {
  const entitled = opts?.isEntitled === true;
  if (!hasIosNfcBridge(bridge)) return makeNfcPorts({ platform: "ios", getState: null, startSession: null, cancelSession: null });
  return makeNfcPorts({
    platform: "ios",
    getState: () => bridge.getReaderAvailability(),
    startSession: ({ timeoutMs }) => bridge.startNdefReadSession({ timeoutMs }),
    cancelSession: typeof bridge.cancelSession === "function" ? () => bridge.cancelSession() : null,
    precheckScan: () => { if (!entitled) throw new Error("nfc_not_entitled"); },
    availabilityOverride: entitled ? undefined : async () => "not_entitled",
  });
}
