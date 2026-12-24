// Pure URL helpers. No URL class, no dependencies: the grammar is deliberately smaller than RFC 3986 and everything outside it is rejected.
export const MAX_LINK_LENGTH = 2048;
export const MAX_PARAM_LENGTH = 256;
/** The only characters an id in a link may have. No dots, so `..` and file names can never appear; no `%`, `/`, `:`, spaces or non-ASCII. */
export const OPAQUE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
export const isOpaqueId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= MAX_PARAM_LENGTH && OPAQUE_ID_RE.test(v);

export interface UrlParts { readonly scheme: string; readonly host: string; readonly path: string; readonly query: string }

export const decodeOnce = (s: string): string | null => { try { return decodeURIComponent(s); } catch { return null; } };

/** A decoded segment must be a plain token: no separators, no control characters, no whitespace, no leftover `%` (double encoding). */
export function cleanSegment(raw: string): string | null {
  const d = decodeOnce(raw);
  return d === null || d.includes("%") || /[\\/\u0000-\u001f\u007f\s]/.test(d) ? null : d;
}

export function splitUrl(t: string): UrlParts | null {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#.*)?$/.exec(t);
  return m ? { scheme: m[1]!.toLowerCase(), host: m[2]!, path: m[3] ?? "", query: m[4] ?? "" } : null;
}

export function queryParam(query: string, name: string): string | null {
  for (const pair of query.split("&")) {
    const i = pair.indexOf("=");
    if ((i < 0 ? pair : pair.slice(0, i)) === name) return cleanSegment(i < 0 ? "" : pair.slice(i + 1));
  }
  return null;
}

/** Hosts of a build setting (comma separated, for example EXPO_PUBLIC_LINK_HOSTS). Invalid entries are dropped, results are lower case. */
export const parseHosts = (list: string | undefined): string[] =>
  (list ?? "").split(",").map((h) => h.trim().toLowerCase()).filter((h) => /^[a-z0-9][a-z0-9.-]*(:\d{1,5})?$/.test(h));
