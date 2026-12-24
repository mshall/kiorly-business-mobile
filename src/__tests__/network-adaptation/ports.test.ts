import { createNetInfoPort, createWebNetworkPort, createManualPort, signalFromNetInfo, signalFromWeb, classifyConnection, sanitizeSignal, UNKNOWN_SIGNAL, type NetInfoLike, type NetInfoStateLike, type WebGlobalLike } from "../../../packages/network-adaptation/src";

describe("NetInfo port (fake NetInfo module, no react-native import)", () => {
  const fakeNetInfo = (initial?: NetInfoStateLike) => {
    let listener: ((s: NetInfoStateLike) => void) | null = null; let removed = 0; let subscriptions = 0;
    const api: NetInfoLike = {
      addEventListener(l) { listener = l; subscriptions++; return () => { listener = null; removed++; }; },
      fetch: initial ? async () => initial : undefined,
    };
    return { api, emit: (s: NetInfoStateLike) => listener?.(s), get removed() { return removed; }, get subscriptions() { return subscriptions; } };
  };

  it("maps connected wifi without claiming a speed", () => {
    const s = signalFromNetInfo({ type: "wifi", isConnected: true, isInternetReachable: true, details: { isConnectionExpensive: false } });
    expect(s).toEqual({ connected: true, internetReachable: true, linkType: "wifi", metered: false });
    expect(classifyConnection(s)).toBe("UNKNOWN");
  });
  it("maps cellular generation and expensive links", () => {
    const s = signalFromNetInfo({ type: "cellular", isConnected: true, isInternetReachable: null, details: { cellularGeneration: "3g", isConnectionExpensive: true } });
    expect(s).toMatchObject({ linkType: "cellular", cellularGeneration: "3g", metered: true });
    expect(s.internetReachable).toBeUndefined();
    expect(classifyConnection(s)).toBe("MODERATE");
  });
  it("none and not connected are offline", () => {
    expect(classifyConnection(signalFromNetInfo({ type: "none", isConnected: false, isInternetReachable: false }))).toBe("OFFLINE");
    expect(classifyConnection(signalFromNetInfo({ type: "none", isConnected: true }))).toBe("OFFLINE");
    expect(classifyConnection(signalFromNetInfo({ type: "wifi", isConnected: true, isInternetReachable: false }))).toBe("OFFLINE");
  });
  it("copies no identifiers even when the platform state carries them", () => {
    const hostile = { type: "wifi", isConnected: true, isInternetReachable: true, details: { ssid: "ClinicWifi", bssid: "aa:bb", ipAddress: "10.0.0.7", subnet: "255.0.0.0", carrier: "Operator", isConnectionExpensive: false } } as unknown as NetInfoStateLike;
    const json = JSON.stringify(signalFromNetInfo(hostile));
    for (const secret of ["ClinicWifi", "aa:bb", "10.0.0.7", "255.0.0.0", "Operator"]) expect(json).not.toContain(secret);
    expect(Object.keys(signalFromNetInfo(hostile)).sort()).toEqual(["connected", "internetReachable", "linkType", "metered"]);
  });
  it("garbage state is UNKNOWN", () => {
    expect(signalFromNetInfo(null)).toBe(UNKNOWN_SIGNAL);
    expect(signalFromNetInfo({ type: 5, isConnected: "yes" } as never)).toEqual({ connected: null, linkType: "unknown" });
  });
  it("is lazy: nothing subscribes until the first subscriber, and the native listener is removed with the last one", async () => {
    const f = fakeNetInfo({ type: "wifi", isConnected: true });
    const port = createNetInfoPort(f.api);
    expect(f.subscriptions).toBe(0); expect(port.read()).toBe(UNKNOWN_SIGNAL);
    const seen: unknown[] = []; const u1 = port.subscribe((s) => seen.push(s)); const u2 = port.subscribe(() => undefined);
    expect(f.subscriptions).toBe(1);
    await Promise.resolve(); await Promise.resolve();
    expect(port.read()).toMatchObject({ connected: true, linkType: "wifi" });
    f.emit({ type: "none", isConnected: false });
    expect(port.read().connected).toBe(false); expect(seen.length).toBeGreaterThan(0);
    u1(); expect(f.removed).toBe(0); u2(); expect(f.removed).toBe(1);
  });
  it("a missing, throwing or rejecting NetInfo degrades to UNKNOWN", async () => {
    expect(createNetInfoPort(null).read()).toBe(UNKNOWN_SIGNAL);
    createNetInfoPort(undefined).subscribe(() => undefined)();
    const throwing: NetInfoLike = { addEventListener() { throw new Error("native module missing"); } };
    const p = createNetInfoPort(throwing); expect(() => p.subscribe(() => undefined)).not.toThrow(); expect(p.read()).toBe(UNKNOWN_SIGNAL);
    const rejecting: NetInfoLike = { addEventListener: () => () => undefined, fetch: () => Promise.reject(new Error("x")) };
    const p2 = createNetInfoPort(rejecting); p2.subscribe(() => undefined); await Promise.resolve(); await Promise.resolve(); expect(p2.read()).toBe(UNKNOWN_SIGNAL);
  });
  it("a throwing listener does not break the others", () => {
    const f = fakeNetInfo(); const port = createNetInfoPort(f.api); const ok = jest.fn();
    port.subscribe(() => { throw new Error("boom"); }); port.subscribe(ok);
    f.emit({ type: "wifi", isConnected: true }); expect(ok).toHaveBeenCalledTimes(1);
  });
});

describe("web port (fake window and navigator)", () => {
  const fakeWeb = (nav: WebGlobalLike["navigator"]) => {
    const handlers: Record<string, Set<() => void>> = { online: new Set(), offline: new Set(), change: new Set() };
    const conn = nav?.connection as { addEventListener?: unknown; removeEventListener?: unknown } | null | undefined;
    if (conn && typeof conn === "object") {
      conn.addEventListener = (_t: string, l: () => void) => handlers.change.add(l);
      conn.removeEventListener = (_t: string, l: () => void) => handlers.change.delete(l);
    }
    const g: WebGlobalLike = {
      navigator: nav,
      addEventListener: (t, l) => handlers[t].add(l),
      removeEventListener: (t, l) => handlers[t].delete(l),
    };
    return { g, handlers, fire: (t: string) => handlers[t].forEach((h) => h()) };
  };

  it("reads Network Information when present", () => {
    const s = signalFromWeb({ navigator: { onLine: true, connection: { effectiveType: "4g", downlink: 9.5, rtt: 50, saveData: true, type: "wifi" } } });
    expect(s).toEqual({ connected: true, effectiveType: "4g", downlinkMbps: 9.5, rttMs: 50, saveData: true, linkType: "wifi" });
    expect(classifyConnection(s)).toBe("FAST");
  });
  it("API absent (Safari, Firefox): only online/offline, class UNKNOWN, never FAST", () => {
    const s = signalFromWeb({ navigator: { onLine: true } });
    expect(s).toEqual({ connected: true }); expect(classifyConnection(s)).toBe("UNKNOWN");
    expect(classifyConnection(signalFromWeb({ navigator: { onLine: false } }))).toBe("OFFLINE");
    expect(classifyConnection(signalFromWeb({ navigator: {} }))).toBe("UNKNOWN");
  });
  it("no window or navigator at all (server render, worker, test): UNKNOWN and safe", () => {
    for (const g of [null, {}, { navigator: null }] as (WebGlobalLike | null)[]) {
      const port = createWebNetworkPort(g); expect(port.read()).toEqual(UNKNOWN_SIGNAL); expect(() => port.subscribe(() => undefined)()).not.toThrow();
    }
  });
  it("hostile or odd values from a browser are dropped", () => {
    const s = signalFromWeb({ navigator: { onLine: "true", connection: { effectiveType: "5g", downlink: -1, rtt: NaN, saveData: "yes", type: "satellite" } } });
    expect(s).toEqual({ connected: null }); expect(classifyConnection(s)).toBe("UNKNOWN");
  });
  it("events: online, offline and connection change reach the listener, and unsubscribe removes all of them", () => {
    const nav = { onLine: true, connection: { effectiveType: "3g" as "3g" | "2g", downlink: 1, rtt: 300, saveData: false } };
    const f = fakeWeb(nav); const port = createWebNetworkPort(f.g); const seen: string[] = [];
    const un = port.subscribe((s) => seen.push(classifyConnection(s)));
    nav.onLine = false; f.fire("offline");
    nav.onLine = true; nav.connection.effectiveType = "2g"; f.fire("change");
    expect(seen).toEqual(["OFFLINE", "SLOW"]);
    un(); expect(f.handlers.online.size + f.handlers.offline.size + f.handlers.change.size).toBe(0);
  });
  it("default global is used when none is given and does not throw in this environment", () => { const p = createWebNetworkPort(); expect(() => p.read()).not.toThrow(); });
});

describe("manual port and sanitiser", () => {
  it("emit updates read and notifies, unsubscribe stops", () => {
    const p = createManualPort(); const seen: unknown[] = []; const u = p.subscribe((s) => seen.push(s));
    p.emit({ connected: true, linkType: "wifi" }); expect(p.read().linkType).toBe("wifi"); expect(seen).toHaveLength(1);
    u(); p.emit({ connected: false }); expect(seen).toHaveLength(1); expect(p.listenerCount).toBe(0);
  });
  it("sanitiser strips unknown fields and out-of-range numbers", () => {
    expect(sanitizeSignal({ connected: true, ssid: "x", downlinkMbps: 1e9, rttMs: 5 })).toEqual({ connected: true, rttMs: 5 });
  });
});
