import { isNfcEnabled } from "./flag";
import { TagHandle } from "./handle";
import { parseRecords } from "./parse";
import { probeNfc } from "./provider";
import type { NfcConfig, NfcEvent, NfcFallback, NfcPorts, NfcPurpose, NfcStatus } from "./types";

export type NfcResult =
  | { status: "read"; handle: TagHandle; source: "mime" | "uri" }
  | { status: "resolved"; identityRef: string }
  | { status: "cancelled" }
  | { status: Exclude<NfcStatus, "read" | "resolved" | "cancelled">; reason?: string; fallback: NfcFallback };

export interface ReadOptions { purpose: NfcPurpose; timeoutMs?: number }
export interface NfcReader { read(options: ReadOptions): Promise<NfcResult>; cancel(): void; isActive(): boolean }

export const DEFAULT_TIMEOUT_MS = 20_000;
export const MIN_TIMEOUT_MS = 1_000;
export const MAX_TIMEOUT_MS = 60_000;
const FALLBACK: NfcFallback = "manual_entry";
/** One read session per native port set (iOS allows one active session; Android shares the one radio). */
const active = new WeakSet<NfcPorts>();

const timeoutOf = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, v)) : DEFAULT_TIMEOUT_MS);

export function createNfcReader(config: NfcConfig): NfcReader {
  const done = (result: NfcResult): NfcResult => {
    if (config.onEvent) {
      const event: NfcEvent = { type: "nfc.read", status: result.status };
      if ("reason" in result && result.reason) event.reason = result.reason;
      try { config.onEvent(event); } catch { /* a diagnostics sink never changes the outcome */ }
    }
    return result;
  };
  const fail = (status: Exclude<NfcStatus, "read" | "resolved" | "cancelled">, reason?: string): NfcResult => (reason ? { status, reason, fallback: FALLBACK } : { status, fallback: FALLBACK });

  return {
    isActive: () => active.has(config.ports),
    cancel() {
      if (!active.has(config.ports)) return;
      try { config.ports.cancel?.(); } catch { /* nothing to do: the scan settles on its own */ }
    },
    async read(options) {
      if (!isNfcEnabled(config.isEnabled)) return done(fail("disabled"));
      const purpose = options?.purpose;
      if (purpose !== "link" && purpose !== "clinical_identity") return done(fail("invalid_tag", "BAD_PURPOSE"));
      if (purpose === "clinical_identity" && !config.identity) return done(fail("unsupported", "NO_IDENTITY_PORT"));
      const probe = await probeNfc(config);
      if (probe.status === "disabled") return done(fail("disabled"));
      if (probe.status === "unsupported") return done(fail("unsupported", probe.reason));
      if (probe.status === "unavailable") return done(fail("unavailable", probe.reason));
      if (active.has(config.ports)) return done(fail("failed", "BUSY"));
      active.add(config.ports);
      try {
        let outcome: unknown;
        try { outcome = await config.ports.scan!({ timeoutMs: timeoutOf(options.timeoutMs) }); } catch { return done(fail("failed", "PORT_FAILED")); }
        const kind = (outcome as { kind?: unknown } | null)?.kind;
        if (kind === "cancelled") return done({ status: "cancelled" });
        if (kind === "timeout") return done(fail("timeout"));
        if (kind !== "tag") return done(fail("failed", "PORT_FAILED"));
        const parsed = parseRecords((outcome as { records: unknown }).records, config.linkToHandle);
        if (!parsed.ok) return done(fail("invalid_tag", parsed.code));
        if (purpose === "link") return done({ status: "read", handle: new TagHandle(parsed.handle), source: parsed.source });
        let ref: string | null;
        try { ref = await config.identity!.resolve(parsed.handle); } catch { return done(fail("failed", "IDENTITY_FAILED")); }
        if (typeof ref !== "string" || ref.length === 0) return done(fail("unknown_identity"));
        return done({ status: "resolved", identityRef: ref });
      } finally { active.delete(config.ports); }
    },
  };
}
