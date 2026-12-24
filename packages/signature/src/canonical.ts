import { fail } from "./errors";
import { sha256OfString } from "./sha256";

/**
 * Canonical content form and hashing. The hash proves INTEGRITY of a byte sequence only: that the text in front of you is the text whose hash was recorded.
 * It does not prove who saw it, who agreed, when, or that the act has any legal effect.
 */
export const HASH_DOMAIN = { content: "kiorly.signature.content.v1\n", receipt: "kiorly.signature.receipt.v1\n", revocation: "kiorly.signature.revocation.v1\n", strokes: "kiorly.signature.strokes.v1\n" } as const;

export const hasLoneSurrogate = (s: string): boolean => {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) { const d = s.charCodeAt(i + 1); if (d >= 0xdc00 && d <= 0xdfff) { i++; continue; } return true; }
    if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
};

/**
 * Canonical consent text: BOM removed, Unicode NFC, every line break (CRLF, CR, U+0085, U+2028, U+2029) becomes LF, trailing spaces and tabs removed per line,
 * trailing line breaks removed. Bidirectional marks and all other characters are kept (Arabic text keeps its direction marks). C0 controls other than tab and
 * line feed, DEL and lone surrogates are rejected. When the engine cannot normalise, this FAILS: a silent skip would give different hashes on different devices.
 */
export function canonicalText(text: string): string {
  if (typeof text !== "string") return fail("CONTENT_INVALID");
  if (typeof text.normalize !== "function") return fail("CANONICALIZATION_UNAVAILABLE");
  let s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (hasLoneSurrogate(s)) return fail("CONTENT_INVALID");
  s = s.replace(/\r\n|\r|\u0085|\u2028|\u2029/g, "\n");
  s = s.normalize("NFC");
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if ((c < 0x20 && c !== 0x0a && c !== 0x09) || c === 0x7f) return fail("CONTENT_INVALID"); }
  s = s.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n").replace(/\n+$/, "");
  if (s.length === 0) return fail("CONTENT_INVALID");
  return s;
}

/** Domain separated hash of the canonical text (lowercase hex SHA-256). The same text in any line-ending or normalisation form gives the same hash. */
export const contentHash = (text: string): string => sha256OfString(HASH_DOMAIN.content + canonicalText(text));

export type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json };

/** Deterministic JSON: object keys sorted, no whitespace, finite numbers only, no undefined (omit the key instead), no lone surrogates, -0 written as 0. */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean": return value ? "true" : "false";
    case "number": if (!Number.isFinite(value)) return fail("FIELD_INVALID"); return Object.is(value, -0) ? "0" : JSON.stringify(value);
    case "string": if (hasLoneSurrogate(value)) return fail("CONTENT_INVALID"); return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) return fail("FIELD_INVALID");
      const o = value as Record<string, unknown>;
      return "{" + Object.keys(o).sort().map((k) => { if (o[k] === undefined) return fail("FIELD_INVALID"); return JSON.stringify(k) + ":" + canonicalJson(o[k]); }).join(",") + "}";
    }
    default: return fail("FIELD_INVALID");
  }
}

export const hashRecord = (domain: string, body: unknown): string => sha256OfString(domain + canonicalJson(body));
