import type { NfcAvailability, NfcConfig, NfcEvent, NfcPlatform, RawRecord, ScanOutcome } from "../../../packages/nfc/src";

export const HANDLE = "tag_0123456789abcdefghjk";
export const ascii = (s: string): Uint8Array => Uint8Array.from(Array.from(s, (c) => c.charCodeAt(0)));
export const uriRec = (prefix: number, rest: string): RawRecord => ({ tnf: 1, type: "U", payload: Uint8Array.from([prefix, ...ascii(rest)]) });
export const mimeRec = (handle: string, type = "application/vnd.kiorly.handle"): RawRecord => ({ tnf: 2, type, payload: ascii(handle) });
export const textRec = (t: string): RawRecord => ({ tnf: 1, type: "T", payload: Uint8Array.from([2, 101, 110, ...ascii(t)]) });

export interface Calls { scan: { timeoutMs: number }[]; cancel: number; resolve: string[]; link: string[]; events: NfcEvent[] }
export function fakeNfc(platform: NfcPlatform = "android", over: {
  availability?: NfcAvailability | undefined | "throw"; omitAvailability?: boolean; omitScan?: boolean; omitCancel?: boolean;
  outcome?: ScanOutcome | "throw" | (() => Promise<ScanOutcome>); isEnabled?: boolean | null | undefined;
  identity?: "none" | "found" | "unknown" | "throw"; omitLink?: boolean;
} = {}): { config: NfcConfig; calls: Calls } {
  const calls: Calls = { scan: [], cancel: 0, resolve: [], link: [], events: [] };
  const outcome = over.outcome ?? { kind: "tag", records: [mimeRec(HANDLE)] };
  const config: NfcConfig = {
    isEnabled: "isEnabled" in over ? over.isEnabled : true,
    onEvent: (e) => { calls.events.push(e); },
    ports: {
      platform: () => platform,
      ...(over.omitAvailability ? {} : { availability: async () => { if (over.availability === "throw") throw new Error("native " + HANDLE); return "availability" in over ? (over.availability as NfcAvailability | undefined) : "ready"; } }),
      ...(over.omitScan ? {} : { scan: async (o: { timeoutMs: number }) => { calls.scan.push(o); if (outcome === "throw") throw new Error("native failure " + HANDLE); return typeof outcome === "function" ? outcome() : outcome; } }),
      ...(over.omitCancel ? {} : { cancel: () => { calls.cancel++; } }),
    },
    ...(over.omitLink ? {} : { linkToHandle: (url: string) => { calls.link.push(url); const m = /^https:\/\/app\.test\.kiorly\.com\/t\/([A-Za-z0-9_-]+)$/.exec(url); return m ? m[1]! : null; } }),
    ...(over.identity && over.identity !== "none" ? { identity: { resolve: async (h: string) => { calls.resolve.push(h); if (over.identity === "throw") throw new Error("id " + h); return over.identity === "unknown" ? null : "idref_opaque_0001"; } } } : {}),
  };
  return { config, calls };
}
