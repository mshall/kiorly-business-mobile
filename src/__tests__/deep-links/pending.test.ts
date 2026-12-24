import { createPendingRouteStore, holdForSignIn, isInAppRoute, replayPendingRoute } from "../../../packages/deep-links/src";
import { staffLinks } from "../../../packages/deep-links/src/presets";

describe("pending route (held until sign-in, replayed once)", () => {
  it("holds a route that needs a session, replays once after sign-in, then forgets", () => {
    const store = createPendingRouteStore();
    const nav: string[] = [];
    const t = staffLinks.resolve("https://app.test.kiorly.com/open/visit:apt_1", { hosts: ["app.test.kiorly.com"] });
    expect(holdForSignIn(store, t)).toBe(true);
    expect(store.peek()).toBe("/clinic/visit/apt_1");
    expect(replayPendingRoute({ store, signedIn: false, navigate: (r) => nav.push(r) })).toBe(false);
    expect(nav).toEqual([]);
    expect(store.peek()).toBe("/clinic/visit/apt_1"); // still held while signed out
    expect(replayPendingRoute({ store, signedIn: true, navigate: (r) => nav.push(r) })).toBe(true);
    expect(nav).toEqual(["/clinic/visit/apt_1"]);
    expect(replayPendingRoute({ store, signedIn: true, navigate: (r) => nav.push(r) })).toBe(false); // once only
    expect(store.take()).toBeNull();
  });
  it("a link that needs no session is never held", () => {
    const store = createPendingRouteStore();
    expect(holdForSignIn(store, staffLinks.resolve("kiorly://signin"))).toBe(false);
    expect(holdForSignIn(store, staffLinks.home)).toBe(false);
    expect(store.peek()).toBeNull();
  });
  it("only in-app paths are accepted: no host, scheme, protocol-relative, backslash, control, whitespace or dot segments", () => {
    const store = createPendingRouteStore();
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "kiorly://open/visit:a", "evil.example/x", "", " /x", "/x y", "/a\nb", "/../x", "/a/../x", "/..", "/./x", "/" + "a".repeat(2100), null as never, 5 as never]) {
      if (bad === null) continue;
      expect({ bad, held: store.set(bad), peek: store.peek() }).toEqual({ bad, held: false, peek: null });
    }
    for (const good of ["/", "/clinic/visit/apt_1", "/pharmacy/rx/rx_9", "/results?q=a%20b"]) expect(isInAppRoute(good)).toBe(true);
  });
  it("a rejected set does not replace a held route; null clears; the newest valid route wins", () => {
    const store = createPendingRouteStore();
    store.set("/clinic/visit/a");
    expect(store.set("//evil.example")).toBe(false);
    expect(store.peek()).toBe("/clinic/visit/a");
    store.set("/clinic/visit/b");
    expect(store.peek()).toBe("/clinic/visit/b");
    expect(store.set(null)).toBe(true);
    expect(store.peek()).toBeNull();
  });
  it("expires after ttlMs (injected clock) and clear() forgets on sign-out", () => {
    let now = 1_000;
    const store = createPendingRouteStore({ ttlMs: 60_000, now: () => now });
    store.set("/clinic/visit/a");
    now += 59_999; expect(store.peek()).toBe("/clinic/visit/a");
    now += 2; expect(store.peek()).toBeNull(); expect(store.take()).toBeNull();
    store.set("/clinic/visit/a"); store.clear(); expect(store.take()).toBeNull();
  });
  it("stores are independent (no module-level state)", () => {
    const a = createPendingRouteStore(); const b = createPendingRouteStore();
    a.set("/clinic/visit/a");
    expect(b.peek()).toBeNull();
  });
});
