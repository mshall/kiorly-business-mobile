import type { RawRecord } from "./types";

export const NFC_MIME_TYPE = "application/vnd.kiorly.handle" as const;
export const MAX_RECORDS = 4;
export const MAX_PAYLOAD_BYTES = 512;
const HANDLE_RE = /^[A-Za-z0-9_-]{20,64}$/;

export type ParseCode = "BAD_SHAPE" | "TOO_LARGE" | "NO_HANDLE" | "AMBIGUOUS";
export type ParseResult = { ok: true; handle: string; source: "mime" | "uri" } | { ok: false; code: ParseCode };

const ascii = (bytes: Uint8Array, from: number): string | null => {
  let s = "";
  for (let i = from; i < bytes.length; i++) { const b = bytes[i]!; if (b > 0x7f) return null; s += String.fromCharCode(b); }
  return s;
};
const validHandle = (s: string | null): s is string => s !== null && HANDLE_RE.test(s) && !/^[0-9]+$/.test(s);
const isRecord = (r: unknown): r is RawRecord => typeof r === "object" && r !== null && Number.isInteger((r as RawRecord).tnf) && typeof (r as RawRecord).type === "string" && (r as RawRecord).payload instanceof Uint8Array;

/**
 * Accepts exactly one thing from a tag: a Kiorly opaque handle, as a MIME record of the Kiorly type or a URI record that the app's link port resolves.
 * Every other record (text, vendor data, foreign links) is ignored and never returned. Results carry a code, never tag content.
 */
export function parseRecords(records: unknown, linkToHandle: ((url: string) => string | null) | undefined): ParseResult {
  if (!Array.isArray(records)) return { ok: false, code: "BAD_SHAPE" };
  if (records.length > MAX_RECORDS) return { ok: false, code: "TOO_LARGE" };
  for (const r of records) {
    if (!isRecord(r)) return { ok: false, code: "BAD_SHAPE" };
    if (r.payload.length > MAX_PAYLOAD_BYTES) return { ok: false, code: "TOO_LARGE" };
  }
  const found: { handle: string; source: "mime" | "uri" }[] = [];
  for (const r of records as RawRecord[]) {
    if (r.tnf === 2 && r.type === NFC_MIME_TYPE) {
      const h = ascii(r.payload, 0);
      if (validHandle(h)) found.push({ handle: h, source: "mime" });
    } else if (r.tnf === 1 && r.type === "U" && linkToHandle && r.payload.length > 0) {
      const prefix = r.payload[0]!;
      const rest = ascii(r.payload, 1);
      if (rest === null || (prefix !== 0 && prefix !== 4)) continue;
      let h: string | null = null;
      try { h = linkToHandle(prefix === 4 ? `https://${rest}` : rest); } catch { h = null; }
      if (validHandle(h)) found.push({ handle: h, source: "uri" });
    }
  }
  if (found.length === 0) return { ok: false, code: "NO_HANDLE" };
  if (found.some((f) => f.handle !== found[0]!.handle)) return { ok: false, code: "AMBIGUOUS" };
  return { ok: true, handle: found[0]!.handle, source: found[0]!.source };
}
