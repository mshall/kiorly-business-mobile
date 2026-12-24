// Closed route-table resolver. A link is matched against a fixed table; the output is an in-app path built from a template plus validated segments.
// Rules (tested with the malicious inputs of both apps): unknown scheme/host/path -> home; https only (http for localhost when allowed); exact host allow-list;
// no userinfo or percent tricks in the host; no URL-valued parameter is ever read, followed or reflected; no token is read from a link; resolving never signs in.
import type { ArgSpec, BuildOptions, IdRoute, LinkResolver, LinkTarget, ResolveOptions, RouteDef, TableConfig } from "./types";
import { MAX_LINK_LENGTH, cleanSegment, decodeOnce, isOpaqueId, parseHosts, queryParam, splitUrl } from "./url";

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const LOCAL_HTTP_RE = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
const HEAD_RE = /^[a-z][a-z0-9-]{0,31}$/;
const KEY_RE = /^[a-z]{2,12}$/;
const FORBIDDEN_NAMES = /^(url|uri|redirect|redirect_uri|next|return|returnto|continue|dest|link|to|token|access_token|code|state)$/i;

export const DEFAULT_HOME: LinkTarget = Object.freeze({ kind: "home", route: "/", requiresSignIn: false });

/** Validates a table when it is built, so a bad table fails at start-up (in tests), never at link time. */
function validateTable(t: TableConfig): void {
  if (!t.schemes.length || t.schemes.some((s) => !/^[a-z][a-z0-9+.-]*$/.test(s) || s === "http" || s === "https" || s === "javascript" || s === "data" || s === "file")) throw new Error("deep-links: invalid scheme list");
  if (!Number.isInteger(t.maxSegments) || t.maxSegments < 1 || t.maxSegments > 8) throw new Error("deep-links: maxSegments must be 1..8");
  const kinds = new Set<string>(); const heads = new Set<string>();
  for (const r of t.routes) {
    if (!r.kind || r.kind === "home" || kinds.has(r.kind)) throw new Error(`deep-links: duplicate or reserved kind "${r.kind}"`);
    kinds.add(r.kind);
    if (!r.heads.length) throw new Error(`deep-links: route "${r.kind}" has no head`);
    for (const h of r.heads) {
      if (!HEAD_RE.test(h) || heads.has(h) || FORBIDDEN_NAMES.test(h)) throw new Error(`deep-links: invalid or duplicate head "${h}"`);
      heads.add(h);
    }
    if (r.arg?.type === "keyed") for (const k of Object.keys(r.arg.keys)) if (!KEY_RE.test(k)) throw new Error(`deep-links: invalid key "${k}" in route "${r.kind}"`);
    if (r.arg && r.arg.type !== "id" && r.arg.type !== "keyed") throw new Error(`deep-links: invalid arg in route "${r.kind}"`);
  }
  if (t.auth && heads.has("auth")) throw new Error('deep-links: head "auth" is reserved when `auth` is configured');
}

function argValue(spec: Extract<ArgSpec, { type: "id" }>, raw: string): string | null {
  if (!isOpaqueId(raw)) return null;
  if (spec.test instanceof RegExp) return spec.test.test(raw) ? raw : null;
  const v = spec.test(raw);
  return v !== null && isOpaqueId(v) ? v : null;
}

export function createLinkResolver(table: TableConfig, behaviour: { isEnabled?: () => boolean } = {}): LinkResolver {
  validateTable(table);
  const home = table.home ?? DEFAULT_HOME;
  const ci = table.caseInsensitiveHeads === true;
  const byHead = new Map<string, RouteDef>();
  for (const r of table.routes) for (const h of r.heads) byHead.set(h, r);
  const byKind = new Map(table.routes.map((r) => [r.kind, r] as const));

  const market = (cc: string | null, o: ResolveOptions): string | undefined => {
    const live = (o.liveMarkets ?? []).map((m) => m.toLowerCase());
    if (!live.length) return undefined; // bootstrap unknown: the app keeps its own market, a link never invents one
    if (cc && table.market!.cc.test(cc) && live.includes(cc)) return cc;
    const def = (o.defaultMarket ?? "").toLowerCase();
    return live.includes(def) ? def : live[0];
  };

  function authTarget(which: string, query: string): LinkTarget {
    const allowed = table.auth!.params;
    const kept: string[] = [];
    for (const pair of query.split("&")) {
      const i = pair.indexOf("=");
      const k = i < 0 ? pair : pair.slice(0, i);
      if (!allowed.includes(k)) continue;
      const v = decodeOnce(i < 0 ? "" : pair.slice(i + 1));
      if (v !== null && v.length <= 2048 && !/[\u0000-\u001f\u007f]/.test(v)) kept.push(`${k}=${encodeURIComponent(v)}`);
    }
    return { kind: "auth", route: `/auth/${which}${kept.length ? `?${kept.join("&")}` : ""}`, requiresSignIn: false };
  }

  function match(pathRaw: string, query: string, o: ResolveOptions, fromScheme: boolean): LinkTarget {
    const segs = pathRaw.split("/").filter((s) => s !== "");
    if (!segs.length || segs.length > table.maxSegments) return home;
    const c: string[] = [];
    for (const s of segs) { const d = cleanSegment(s); if (d === null) return home; c.push(d); }
    let base: { cc?: string; locale?: string } = {};
    if (table.market) {
      let linkCc = queryParam(query, "cc");
      let locale: string | undefined;
      if (table.market.locales.includes(c[0]!.toLowerCase()) && c.length >= 3 && table.market.cc.test(c[1]!.toLowerCase())) { locale = c[0]!.toLowerCase(); linkCc = c[1]!.toLowerCase(); c.splice(0, 2); }
      const cc = market(linkCc, o);
      base = { ...(cc ? { cc } : {}), ...(locale ? { locale } : {}) };
    }
    const [headRaw, a, ...rest] = c;
    const head = ci ? headRaw!.toLowerCase() : headRaw!;
    if (fromScheme && table.auth && head === "auth" && (a === "callback" || a === "logout") && !rest.length) return authTarget(a, query);
    const r = byHead.get(head); // a Map: prototype names never match
    if (!r) return home;
    if ((r.via === "web" && fromScheme) || (r.via === "scheme" && !fromScheme)) return home;
    if (!r.arg) return a && !r.ignoreRest ? home : { kind: r.kind, route: r.route, requiresSignIn: r.requiresSignIn, ...base };
    if (!a || rest.length) return home;
    if (r.arg.type === "keyed") {
      const m = /^([a-z]{2,12}):(.+)$/.exec(a);
      const tpl = m && own(r.arg.keys, m[1]!) ? r.arg.keys[m[1]!] : undefined; // own keys only
      return tpl && r.arg.id.test(m![2]!) && isOpaqueId(m![2]!) ? { kind: r.kind, route: tpl(m![2]!), requiresSignIn: r.requiresSignIn, ...(r.extra ? r.extra(m![2]!) : {}), ...base } : home;
    }
    const v = argValue(r.arg, a);
    return v === null ? home : { kind: r.kind, route: (r as IdRoute).route(v), requiresSignIn: r.requiresSignIn, ...(r.extra ? r.extra(v) : {}), ...base };
  }

  function resolve(raw: unknown, o: ResolveOptions = {}): LinkTarget {
    if (typeof raw !== "string" || !raw) return home;
    try {
      if (behaviour.isEnabled && !behaviour.isEnabled()) return home; // kill switch kuxf.deep_links: every link opens Home
      const t = raw.trim();
      if (t.length > MAX_LINK_LENGTH || /[\u0000-\u001f\u007f\\]/.test(t) || t.startsWith("//")) return home;
      if (t.startsWith("/")) { // a bare path: the OS only hands over paths of verified associated domains
        const q = t.indexOf("?"); const h = t.indexOf("#");
        const end = Math.min(...[q, h, t.length].filter((n) => n >= 0));
        return match(t.slice(0, end), q >= 0 ? t.slice(q + 1, h > q ? h : undefined) : "", o, false);
      }
      const p = splitUrl(t);
      if (!p) return home;
      if (table.schemes.includes(p.scheme)) return /[@:%]/.test(p.host) ? home : match(`/${p.host}${p.path}`, p.query, o, true); // scheme://<first segment>/...
      if (p.scheme !== "https" && !(p.scheme === "http" && o.allowInsecureLocal && LOCAL_HTTP_RE.test(p.host))) return home;
      if (p.host.includes("@") || p.host.includes("%")) return home; // userinfo tricks: kiorly.com@evil.example
      return (o.hosts ?? []).map((x) => x.toLowerCase()).includes(p.host.toLowerCase()) ? match(p.path, p.query, o, false) : home;
    } catch { return home; }
  }

  function build(kind: string, arg: { id?: string; key?: string } | undefined, o: BuildOptions): string | null {
    const r = byKind.get(kind);
    if (!r || (o.via === "web" && r.via === "scheme") || (o.via === "scheme" && r.via === "web")) return null;
    let tail: string;
    if (!r.arg) tail = r.heads[0]!;
    else if (r.arg.type === "keyed") {
      const key = arg?.key, id = arg?.id;
      if (!key || !own(r.arg.keys, key) || !isOpaqueId(id) || !r.arg.id.test(id)) return null;
      tail = `${r.heads[0]}/${key}:${id}`;
    } else {
      const id = arg?.id;
      if (!id) return null;
      const v = argValue(r.arg, id);
      if (v === null) return null;
      tail = `${r.heads[0]}/${v}`;
    }
    let prefix = "";
    if (table.market && (o.locale || o.cc)) {
      if (!o.locale || !o.cc || !table.market.locales.includes(o.locale) || !table.market.cc.test(o.cc)) return null;
      prefix = `${o.locale}/${o.cc}/`;
    }
    if (o.via === "scheme") return table.market && prefix ? null : `${table.schemes[0]}://${tail}`; // market prefix is a web form only
    const host = (o.host ?? o.hosts?.[0] ?? "").toLowerCase();
    if (!parseHosts(host).length || (o.hosts && !o.hosts.map((x) => x.toLowerCase()).includes(host))) return null;
    return `https://${host}/${prefix}${tail}`;
  }

  return { resolve, build, home, kinds: table.routes.map((r) => r.kind) };
}
