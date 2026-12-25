export type NfcStateName = "ready" | "off" | "no_hardware" | "not_entitled";
export type NfcPlatformShape = "ios" | "android" | "harmonyos" | "web" | "unknown";

export interface NfcRawRecordShape {
  tnf: number;
  type: string;
  payload: Uint8Array;
}

export type NfcScanOutcomeShape =
  | { kind: "tag"; records: NfcRawRecordShape[] }
  | { kind: "cancelled" }
  | { kind: "timeout" };

export interface NfcPortsShape {
  platform: () => NfcPlatformShape;
  availability?: () => Promise<NfcStateName | undefined>;
  scan?: (options: { timeoutMs: number }) => Promise<NfcScanOutcomeShape>;
  cancel?: () => void;
}

export interface NfcFactoryInput {
  readonly platform: "ios" | "android";
  readonly getState: (() => Promise<unknown>) | null;
  readonly startSession: ((opts: { timeoutMs: number; discovery: "NDEF" }) => Promise<unknown>) | null;
  readonly cancelSession: (() => unknown) | null;
  readonly precheckScan?: () => void;
  readonly availabilityOverride?: () => Promise<NfcStateName>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const isByteArray = (v: unknown): v is number[] => Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);

function toPayload(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return new Uint8Array(v);
  if (typeof ArrayBuffer !== "undefined" && v instanceof ArrayBuffer) return new Uint8Array(v);
  if (isByteArray(v)) return new Uint8Array(v);
  return new Uint8Array(0);
}

function cleanRecord(r: unknown): NfcRawRecordShape {
  if (!isObj(r)) return { tnf: -1, type: "", payload: new Uint8Array(0) };
  const tnf = typeof r.tnf === "number" && Number.isInteger(r.tnf) ? r.tnf : -1;
  const type = typeof r.type === "string" ? r.type : "";
  return { tnf, type, payload: toPayload(r.payload) };
}

export function normalizeNfcOutcome(raw: unknown): NfcScanOutcomeShape {
  if (!isObj(raw)) throw new Error("nfc_bad_outcome");
  if (raw.kind === "cancelled") return { kind: "cancelled" };
  if (raw.kind === "timeout") return { kind: "timeout" };
  if (raw.kind === "tag") {
    return { kind: "tag", records: (Array.isArray(raw.records) ? raw.records : []).map(cleanRecord) };
  }
  throw new Error("nfc_bad_outcome");
}

const toState = (v: unknown): NfcStateName | undefined =>
  v === "ready" || v === "off" || v === "no_hardware" || v === "not_entitled" ? v : undefined;

const timeoutOf = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 20_000);

export function makeNfcPorts(input: NfcFactoryInput): NfcPortsShape {
  let sessionActive = false;
  const base: NfcPortsShape = { platform: () => input.platform };
  if (!input.getState || !input.startSession) {
    return input.cancelSession ? { ...base, cancel: () => runCancel(input.cancelSession!) } : base;
  }
  return {
    platform: () => input.platform,
    availability: async () => {
      if (input.availabilityOverride) return input.availabilityOverride();
      try {
        return toState(await input.getState!());
      } catch {
        return undefined;
      }
    },
    scan: async (options: { timeoutMs: number }) => {
      input.precheckScan?.();
      if (sessionActive) throw new Error("nfc_session_busy");
      sessionActive = true;
      try {
        const raw = await input.startSession!({ timeoutMs: timeoutOf(options?.timeoutMs), discovery: "NDEF" });
        return normalizeNfcOutcome(raw);
      } catch {
        throw new Error("nfc_scan_failed");
      } finally {
        sessionActive = false;
      }
    },
    cancel: () => {
      if (input.cancelSession) runCancel(input.cancelSession);
    },
  };
}

function runCancel(fn: () => unknown): void {
  try {
    const r = fn();
    if (r && typeof (r as Promise<unknown>).catch === "function") void (r as Promise<unknown>).catch(() => {});
  } catch {
    // cancel is best-effort; an in-flight native scan settles on its own
  }
}
