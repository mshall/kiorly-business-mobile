import { linkOwner, routeLink, routeNotification, type RouteContext } from "@/lib/crossAppRoute";

const base: RouteContext = { businessHosts: ["business.test.kiorly.com"], patientHosts: ["test.kiorly.com"], providerSession: true, membership: "active", patientAppInstalled: false };
const biz = "https://business.test.kiorly.com/open/visit:apt_1";
const pat = "https://test.kiorly.com/l/li_abcdefghijklmnopqrstuv";

describe("V4-C cross-app routing (M07)", () => {
  it("classifies owners by exact host and scheme, never by substring", () => {
    expect(linkOwner(biz, base)).toBe("business");
    expect(linkOwner(pat, base)).toBe("patient");
    expect(linkOwner("kiorly://open/visit:a", base)).toBe("business");
    expect(linkOwner("kiorly-patient://passport", base)).toBe("patient");
    for (const u of ["https://business.test.kiorly.com.evil.example/x", "https://x@business.test.kiorly.com/x", "http://business.test.kiorly.com/x", "javascript:alert(1)", "//business.test.kiorly.com/x", "", null, 5]) expect(linkOwner(u as unknown, base)).toBe("unknown");
  });
  it("business link: signed-in provider opens, signed-out holds, patient-only credential is never elevated", () => {
    expect(routeLink(biz, base)).toEqual({ action: "open", route: "/clinic/visit/apt_1" });
    expect(routeLink(biz, { ...base, providerSession: false })).toEqual({ action: "hold-for-sign-in", route: "/clinic/visit/apt_1" });
    expect(routeLink(biz, { ...base, providerSession: false, patientSessionOnly: true })).toEqual({ action: "sign-in-as-provider", reason: "patient-session-only" });
  });
  it("suspended, no-access and revoked membership never open the target", () => {
    expect(routeLink(biz, { ...base, membership: "suspended" })).toEqual({ action: "reject", reason: "suspended" });
    expect(routeLink(biz, { ...base, membership: "none" })).toEqual({ action: "reject", reason: "no-access" });
  });
  it("patient link in this app: handoff only when the patient app is installed, otherwise web; never opened here", () => {
    expect(routeLink(pat, base)).toEqual({ action: "web-fallback", target: pat, reason: "app-not-installed" });
    expect(routeLink(pat, { ...base, patientAppInstalled: true })).toEqual({ action: "handoff-patient-app", target: pat });
    expect(routeLink(pat, { ...base, patientAppInstalled: true, webOnlyUser: true })).toMatchObject({ action: "web-fallback", reason: "web-only-user" });
    expect(routeLink(pat, { ...base, providerSession: false })).not.toMatchObject({ action: "open" });
  });
  it("patient links: contract paths only, no query or fragment leaves this app, look-alike authorities are not the patient host", () => {
    for (const path of ["/ar/eg/doctor/dr-x", "/en/eg/clinic/al-nour", "/invite/abc", "/r/AB12CD34", "/q/7xk2m9qp", "/appointment/apt_1", "/a/x", "/l/li_x"])
      expect(routeLink(`https://test.kiorly.com${path}?token=SECRET#f`, base)).toEqual({ action: "web-fallback", target: `https://test.kiorly.com${path}`, reason: "app-not-installed" });
    for (const path of ["", "/", "/pricing", "/l", "/l/..", "/l/%2e%2e/x", "/r/a%2Fb"]) expect(routeLink(`https://test.kiorly.com${path}`, base)).toEqual({ action: "reject", reason: "unknown-link" });
    expect(linkOwner("https://test.kiorly.com@evil.example/l/x", base)).toBe("unknown");
    expect(linkOwner("https://test.kiorly.com%2f.evil.example/l/x", base)).toBe("unknown");
    expect(routeLink("kiorly-patient://auth/callback?code=SECRET", base)).toMatchObject({ target: "kiorly-patient://auth/callback" });
  });
  it("expired invitation, wrong user and region mismatch are rejected for both apps (server facts, not URL contents)", () => {
    for (const u of [biz, pat]) {
      expect(routeLink(u, { ...base, invitation: { expired: true } })).toEqual({ action: "reject", reason: "expired-invitation" });
      expect(routeLink(u, { ...base, currentUserId: "u1", invitation: { addressedUserId: "u2" } })).toEqual({ action: "reject", reason: "wrong-user" });
      expect(routeLink(u, { ...base, accountRegion: "EG", invitation: { region: "AE" } })).toEqual({ action: "reject", reason: "region-mismatch" });
    }
    expect(routeLink(biz, { ...base, currentUserId: "u1", accountRegion: "EG", invitation: { addressedUserId: "u1", region: "EG" } }).action).toBe("open");
  });
  it("web-only users get the web flow for gated business links", () => {
    expect(routeLink(biz, { ...base, webOnlyUser: true })).toMatchObject({ action: "web-fallback", reason: "web-only-user" });
  });
  it("unknown hosts and URL-valued tricks are rejected", () => {
    for (const u of ["https://evil.example/open/visit:a", "https://business.test.kiorly.com/open/visit:https%3A%2F%2Fevil.example"]) expect(routeLink(u, base).action).not.toBe("open");
  });
  it("notifications carry a closed key:id, no URL; other-app pushes are never opened here", () => {
    expect(routeNotification({ app: "business", key: "rx", id: "rx_9" }, base)).toEqual({ action: "open", route: "/pharmacy/rx/rx_9" });
    expect(routeNotification({ app: "business", key: "constructor", id: "x" }, base).action).not.toBe("open");
    expect(routeNotification({ app: "patient" }, base).action).toBe("web-fallback");
    expect(routeNotification({ app: "patient" }, { ...base, patientAppInstalled: true }).action).toBe("handoff-patient-app");
    expect(routeNotification({}, base)).toEqual({ action: "reject", reason: "unknown-link" });
  });
  it("no PHI, credential or token ever appears in a decision", () => {
    const d = JSON.stringify(routeLink("https://business.test.kiorly.com/open/visit:apt_1?token=SECRET&nid=1234", base));
    expect(d).not.toMatch(/SECRET|token|1234/);
  });
});
