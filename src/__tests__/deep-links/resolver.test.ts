import { DEEP_LINKS_FLAG, DEFAULT_HOME, MAX_PARAM_LENGTH, createLinkResolver, isOpaqueId, parseHosts } from "../../../packages/deep-links/src";
import type { TableConfig } from "../../../packages/deep-links/src";
import { PATIENT_LINK_TABLE, patientLinks, staffLinks } from "../../../packages/deep-links/src/presets";

const hosts = ["app.test.kiorly.com"];
const phosts = ["kiorly.com"];

describe("table validation (a bad table fails at construction, never at link time)", () => {
  const ok: TableConfig = { schemes: ["kiorly"], maxSegments: 3, routes: [{ kind: "x", heads: ["x"], arg: { type: "id", test: /^[a-z]+$/ }, route: (a) => `/x/${a}`, requiresSignIn: false }] };
  it("accepts a minimal table", () => { expect(() => createLinkResolver(ok)).not.toThrow(); });
  it.each([
    ["no scheme", { ...ok, schemes: [] }],
    ["javascript scheme", { ...ok, schemes: ["javascript"] }],
    ["https scheme (a web host is never a scheme)", { ...ok, schemes: ["https"] }],
    ["maxSegments 0", { ...ok, maxSegments: 0 }],
    ["maxSegments 9", { ...ok, maxSegments: 9 }],
    ["reserved kind home", { ...ok, routes: [{ ...ok.routes[0]!, kind: "home" }] }],
    ["duplicate kind", { ...ok, routes: [ok.routes[0]!, { ...ok.routes[0]!, heads: ["y"] }] }],
    ["duplicate head", { ...ok, routes: [ok.routes[0]!, { ...ok.routes[0]!, kind: "y" }] }],
    ["upper-case head", { ...ok, routes: [{ ...ok.routes[0]!, heads: ["X"] }] }],
    ["a head named like a redirect parameter", { ...ok, routes: [{ ...ok.routes[0]!, heads: ["redirect"] }] }],
    ["a head named like a token", { ...ok, routes: [{ ...ok.routes[0]!, heads: ["token"] }] }],
    ["head auth with the auth route enabled", { ...ok, auth: { params: ["code"] }, routes: [{ ...ok.routes[0]!, heads: ["auth"] }] }],
    ["bad key", { ...ok, routes: [{ kind: "k", heads: ["k"], arg: { type: "keyed", keys: { "A-b": (i: string) => i }, id: /./ }, requiresSignIn: true }] }],
  ] as [string, TableConfig][])("rejects %s", (_n, t) => { expect(() => createLinkResolver(t)).toThrow(/deep-links/); });
});

describe("kill switch kuxf.deep_links", () => {
  it("flag key is the catalogue key", () => { expect(DEEP_LINKS_FLAG).toBe("kuxf.deep_links"); });
  it("OFF: every link opens Home, ON again: links resolve", () => {
    let on = false;
    const r = createLinkResolver({ schemes: ["kiorly"], maxSegments: 3, routes: [{ kind: "x", heads: ["x"], arg: { type: "id", test: /^[a-z]+$/ }, route: (a) => `/x/${a}`, requiresSignIn: false }] }, { isEnabled: () => on });
    expect(r.resolve("kiorly://x/abc")).toBe(r.home);
    on = true;
    expect(r.resolve("kiorly://x/abc")).toMatchObject({ kind: "x", route: "/x/abc" });
  });
  it("home is the safe default target and is frozen", () => { expect(DEFAULT_HOME).toEqual({ kind: "home", route: "/", requiresSignIn: false }); expect(Object.isFrozen(DEFAULT_HOME)).toBe(true); });
});

describe("opaque ids only", () => {
  it.each(["Dr Amira Samy", "amira@clinic.example", "+201001234567", "01001234567.5", "https://evil.example", "a/b", "a:b", "a.b", "..", "", "-lead", "د-أمير", "a%20b", "x".repeat(MAX_PARAM_LENGTH + 1)])("%j is not an id", (v) => { expect(isOpaqueId(v)).toBe(false); });
  it.each(["apt_123", "P-42", "cmwz4jnfl001l", "A".repeat(MAX_PARAM_LENGTH)])("%j is an id", (v) => { expect(isOpaqueId(v)).toBe(true); });
  it("a build never carries a name, phone number, e-mail address, token-like value or URL", () => {
    for (const bad of ["Amira Samy", "amira@clinic.example", "+201001234567", "https://evil.example/x", "a b", "a.b", "../x", "visit:1"]) {
      expect({ bad, v: staffLinks.build("open", { key: "visit", id: bad }, { via: "web", hosts }) }).toEqual({ bad, v: null });
      expect({ bad, v: patientLinks.build("doctor", { id: bad }, { via: "web", hosts: phosts }) }).toEqual({ bad, v: null });
    }
  });
});

describe("defence in depth: a permissive route test cannot let a non-opaque value through", () => {
  const r = createLinkResolver({
    schemes: ["kiorly"], maxSegments: 4,
    routes: [
      { kind: "any", heads: ["any"], arg: { type: "id", test: /.*/ }, route: (a) => `/any/${a}`, requiresSignIn: false },
      { kind: "fn", heads: ["fn"], arg: { type: "id", test: (v) => v }, route: (a) => `/fn/${a}`, requiresSignIn: false },
      { kind: "kd", heads: ["kd"], arg: { type: "keyed", keys: { ab: (i) => `/kd/${i}` }, id: /.*/ }, requiresSignIn: true },
    ],
  });
  it.each(["a.b", "..", "<x>", "a@b", "a+b", "a,b", "x".repeat(MAX_PARAM_LENGTH + 1)])("%j", (v) => {
    for (const u of [`kiorly://any/${v}`, `kiorly://fn/${v}`, `kiorly://kd/ab:${v}`]) expect({ u, k: r.resolve(u).kind }).toEqual({ u, k: "home" });
    expect(r.build("any", { id: v }, { via: "scheme" })).toBeNull();
    expect(r.build("kd", { key: "ab", id: v }, { via: "scheme" })).toBeNull();
  });
  it("a normaliser may not return a non-opaque value", () => {
    const n = createLinkResolver({ schemes: ["kiorly"], maxSegments: 2, routes: [{ kind: "n", heads: ["n"], arg: { type: "id", test: () => "https://evil.example" }, route: (a) => `/n/${a}`, requiresSignIn: false }] });
    expect(n.resolve("kiorly://n/abc")).toBe(n.home);
  });
});

describe("link builder (same table, opaque ids only)", () => {
  it("builds the canonical staff link and resolves back to the same route", () => {
    for (const [key, id] of [["visit", "apt_1"], ["patient", "P-42"], ["rx", "rx_9"], ["round", "r1"], ["specimen", "cmwz4jnfl001l"], ["growth", "me"]] as const) {
      const web = staffLinks.build("open", { key, id }, { via: "web", hosts })!;
      expect(web).toBe(`https://app.test.kiorly.com/open/${key}:${id}`);
      const scheme = staffLinks.build("open", { key, id }, { via: "scheme" })!;
      expect(scheme).toBe(`kiorly://open/${key}:${id}`);
      expect(staffLinks.resolve(web, { hosts })).toEqual(staffLinks.resolve(scheme));
      expect(staffLinks.resolve(web, { hosts }).kind).toBe("open");
    }
  });
  it("refuses an unknown kind, unknown key, prototype key, missing id, wrong host, missing host, route used on the wrong channel", () => {
    expect(staffLinks.build("nope", { id: "a" }, { via: "web", hosts })).toBeNull();
    expect(staffLinks.build("open", { key: "unknown", id: "a" }, { via: "web", hosts })).toBeNull();
    expect(staffLinks.build("open", { key: "constructor", id: "a" }, { via: "web", hosts })).toBeNull();
    expect(staffLinks.build("open", { key: "visit" }, { via: "web", hosts })).toBeNull();
    expect(staffLinks.build("open", undefined, { via: "web", hosts })).toBeNull();
    expect(staffLinks.build("open", { key: "visit", id: "a" }, { via: "web", hosts, host: "evil.example" })).toBeNull();
    expect(staffLinks.build("open", { key: "visit", id: "a" }, { via: "web" })).toBeNull();
    expect(staffLinks.build("open", { key: "visit", id: "a" }, { via: "web", host: "bad host" })).toBeNull();
    expect(patientLinks.build("visit-status", { id: "abcdEFGH1234" }, { via: "web", hosts: phosts })).toBeNull(); // scheme-only route
    expect(patientLinks.build("auth", undefined, { via: "scheme" })).toBeNull(); // the sign-in redirect is never built
  });
  it("patient links: normalisation, locale and market prefix (web only), aliases use the first head", () => {
    expect(patientLinks.build("invite", { id: "7xk2m9qp" }, { via: "web", hosts: phosts })).toBe("https://kiorly.com/invite/7XK2M9QP");
    expect(patientLinks.build("doctor", { id: "dr-x" }, { via: "web", hosts: phosts, locale: "ar", cc: "eg" })).toBe("https://kiorly.com/ar/eg/doctor/dr-x");
    expect(patientLinks.build("doctor", { id: "dr-x" }, { via: "web", hosts: phosts, locale: "ar" })).toBeNull();
    expect(patientLinks.build("doctor", { id: "dr-x" }, { via: "web", hosts: phosts, locale: "xx", cc: "eg" })).toBeNull();
    expect(patientLinks.build("doctor", { id: "dr-x" }, { via: "scheme", locale: "ar", cc: "eg" })).toBeNull();
    expect(patientLinks.build("appointment", { id: "apt_1" }, { via: "scheme" })).toBe("kiorly-patient://appointment/apt_1");
    expect(patientLinks.build("claim", undefined, { via: "scheme" })).toBe("kiorly-patient://claim");
    expect(patientLinks.build("review", { id: "bad" }, { via: "scheme" })).toBeNull();
  });
  it("every kind of both presets that can be built round-trips to its own kind", () => {
    const sample: Record<string, { id?: string; key?: string }> = {
      "doctor": { id: "dr-x" }, clinic: { id: "al-nour" }, referral: { id: "AB12CD34" }, invite: { id: "7XK2M9QP" }, provider: { id: "7XK2M9QP" }, intent: { id: "li_" + "a".repeat(22) },
      review: { id: "sv1" + "a".repeat(60) }, appointment: { id: "apt_1" }, claim: {}, "visit-status": { id: "abcdEFGH1234" },
    };
    for (const kind of patientLinks.kinds) {
      const via = kind === "visit-status" ? "scheme" : "web";
      const url = patientLinks.build(kind, sample[kind], { via, hosts: phosts });
      expect({ kind, url: !!url }).toEqual({ kind, url: true });
      expect(patientLinks.resolve(url, { hosts: phosts }).kind).toBe(kind);
    }
    expect(PATIENT_LINK_TABLE.routes.length).toBe(patientLinks.kinds.length);
  });
});

describe("properties over hostile input (deterministic fuzz)", () => {
  const frags = ["https://", "http://", "kiorly://", "kiorly-patient://", "//", "/", "\\", "..", "%2e%2e", "%252e", "%2f", "%5c", "%00", "%0a", "@", ":", "?", "#", "&", "=", "open", "signin", "auth", "callback", "visit:", "growth:", "doctor", "r", "q", "a", "appointment", "ar/eg", "app.test.kiorly.com", "kiorly.com", "evil.example", "to=", "redirect=", "https%3A%2F%2Fevil.example", "javascript:", "data:", "\u0000", "\n", " ", "<script>", "عيادة", "x".repeat(70), "apt_1", "AB12CD34", "7XK2M9QP"];
  let seed = 20261226;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const gen = () => Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => frags[Math.floor(rnd() * frags.length)]).join("");
  const inApp = /^\/(?!\/)[^\\\u0000-\u001f\u007f\s]*$/;
  it.each([["staff", staffLinks, hosts], ["patient", patientLinks, phosts]] as const)("%s: never throws, always an in-app path, never reflects a host or URL", (_n, resolver, h) => {
    for (let i = 0; i < 6000; i++) {
      const raw = gen();
      const variants = [raw, `https://${h[0]}/${raw}`, `${resolver === staffLinks ? "kiorly" : "kiorly-patient"}://${raw}`, `/${raw}`];
      for (const v of variants) {
        const t = resolver.resolve(v, { hosts: h, liveMarkets: ["EG"], defaultMarket: "EG" });
        expect({ v, ok: inApp.test(t.route) }).toEqual({ v, ok: true });
        expect({ v, bad: /evil|:\/\/|javascript|data:/i.test(t.route) }).toEqual({ v, bad: false });
        expect(Object.keys(t).every((k) => ["kind", "route", "requiresSignIn", "cc", "locale", "ref"].includes(k))).toBe(true);
      }
    }
  });
  it("non-string input is Home", () => { for (const v of [undefined, null, 5, {}, [], true, Symbol("x")]) expect(staffLinks.resolve(v as never)).toBe(staffLinks.home); });
  it("hosts come from the caller only: none given means scheme links only", () => {
    expect(staffLinks.resolve("https://app.test.kiorly.com/open/visit:a")).toBe(staffLinks.home);
    expect(staffLinks.resolve("kiorly://open/visit:a").kind).toBe("open");
  });
  it("parseHosts drops anything that is not a bare host[:port]", () => {
    expect(parseHosts("A.example.com, https://x ,b c,,-bad.example,ok.example:8443,1.example,.dot.example")).toEqual(["a.example.com", "ok.example:8443", "1.example"]);
    expect(parseHosts(undefined)).toEqual([]);
  });
});
