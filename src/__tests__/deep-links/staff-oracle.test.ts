// Oracle: the staff app's own src/__tests__/deep-link.test.ts, resolver part, run unchanged against the package preset (STAFF_HOME = HOME, STAFF_OPEN_ROUTE_KEYS = OPEN_ROUTE_KEYS).
// The `native intent handler` and `native config` parts exercise app code (app/+native-intent, app.config) and stay in the app; their pending-route behaviour is covered by pending.test.ts.
import { STAFF_HOME as HOME, STAFF_OPEN_ROUTE_KEYS as OPEN_ROUTE_KEYS, configuredHosts, resolveStaffLink } from "../../../packages/deep-links/src/presets";
import { createPendingRouteStore } from "../../../packages/deep-links/src";

const r = (u: unknown) => resolveStaffLink(u, { hosts: ["app.test.kiorly.com"] });

describe("staff app deep links (GRW-P1-H)", () => {
  it("the existing /signin/* and /open/* association paths still resolve", () => {
    expect(r("https://app.test.kiorly.com/signin")).toMatchObject({ kind: "signin", route: "/sign-in" });
    expect(r("https://app.test.kiorly.com/signin/callback?code=abc&state=xyz")).toMatchObject({ kind: "signin", route: "/sign-in" }); // the code is never read
    expect(r("https://app.test.kiorly.com/open/visit:apt_123")).toEqual({ kind: "open", route: "/clinic/visit/apt_123", requiresSignIn: true });
    expect(r("https://app.test.kiorly.com/open/patient:P-42").route).toBe("/clinic/patient/P-42");
    expect(r("https://app.test.kiorly.com/open/rx:rx_9").route).toBe("/pharmacy/rx/rx_9");
    expect(r("kiorly://open/specimen:cmwz4jnfl001l").route).toBe("/lab/results/cmwz4jnfl001l");
    expect(r("kiorly://open/specimen:..%2Fsecret").route).toBe("/");
    expect(r("https://app.test.kiorly.com/open/growth:me")).toMatchObject({ kind: "open", route: "/clinic/growth", requiresSignIn: true }); // GRW-P1-L
    // GRW-P2-C: the closed set of Growth screens; any other id (including prototype names) opens the hub, never a path taken from the link
    for (const [id, route] of [["share", "/clinic/growth-share"], ["slots", "/clinic/growth-slots"], ["statements", "/clinic/growth-statements"], ["verification", "/clinic/growth-verification"]]) {
      expect(r(`kiorly://open/growth:${id}`)).toMatchObject({ kind: "open", route, requiresSignIn: true });
      expect(r(`https://app.test.kiorly.com/open/growth:${id}`)).toMatchObject({ route });
    }
    for (const id of ["constructor", "__proto__", "toString", "x..y"]) expect(r(`kiorly://open/growth:${id}`).route === "/clinic/growth" || r(`kiorly://open/growth:${id}`).kind === "home").toBe(true);
    expect(r("https://app.test.kiorly.com/open/round:r1").route).toBe("/clinic/round/r1");
    expect(r("kiorly://open/visit:apt_123").route).toBe("/clinic/visit/apt_123");
  });
  it("the Passport redirect keeps working (scheme only, OIDC parameters only)", () => {
    expect(r("kiorly://auth/callback?code=a1&state=s1&to=https%3A%2F%2Fevil.example&token=zzz")).toMatchObject({ kind: "auth", route: "/auth/callback?code=a1&state=s1" });
    expect(r("kiorly://auth/logout").route).toBe("/auth/logout");
    expect(r("https://app.test.kiorly.com/auth/callback?code=a&state=b").kind).toBe("home");
  });
  it("route keys are a closed list of key:id pairs, never URLs", () => {
    expect(Object.keys(OPEN_ROUTE_KEYS).sort()).toEqual(["growth", "patient", "round", "rx", "specimen", "visit"]);
    for (const u of [
      "https://app.test.kiorly.com/open/https:evil.example", "https://app.test.kiorly.com/open/visit:https%3A%2F%2Fevil.example", "https://app.test.kiorly.com/open/visit:..%2F..%2Fx", "https://app.test.kiorly.com/open/visit:a/b",
      "https://app.test.kiorly.com/open/unknown:abc", "https://app.test.kiorly.com/open/visit", "https://app.test.kiorly.com/open/visit:", "https://app.test.kiorly.com/open/visit:%252e%252e", "https://app.test.kiorly.com/open/visit:" + "a".repeat(70),
      "https://app.test.kiorly.com/open/visit:a%00b", "https://app.test.kiorly.com/open/visit:<script>", "https://app.test.kiorly.com/open/__proto__:x", "https://app.test.kiorly.com/open/constructor:x",
    ]) expect({ u, k: r(u).kind }).toEqual({ u, k: "home" });
  });
  it("hosts: exact allow-list, https only, no userinfo tricks", () => {
    for (const u of ["https://evil.example/open/visit:a", "https://app.test.kiorly.com.evil.example/open/visit:a", "https://app.test.kiorly.com@evil.example/open/visit:a", "https://evil@app.test.kiorly.com/open/visit:a", "http://app.test.kiorly.com/open/visit:a", "javascript:alert(1)", "//evil.example/open/visit:a", "https://kiorly.com/open/visit:a", "file:///etc/passwd"]) expect(r(u).kind).toBe("home");
    expect(configuredHosts("app.test.kiorly.com, http://bad ,app.staging.kiorly.com")).toEqual(["app.test.kiorly.com", "app.staging.kiorly.com"]);
  });
  it("URL-valued parameters are never followed", () => {
    for (const n of ["to", "url", "redirect", "next", "returnTo", "continue"]) {
      const t = r(`https://app.test.kiorly.com/open/visit:apt_1?${n}=https%3A%2F%2Fevil.example`);
      expect(JSON.stringify(t)).not.toMatch(/evil|https?:/i);
    }
    expect(r(undefined)).toEqual(HOME); expect(r(5)).toEqual(HOME); expect(r("")).toEqual(HOME);
  });
});

