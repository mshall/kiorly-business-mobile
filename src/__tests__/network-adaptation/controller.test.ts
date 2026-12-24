import { createManualPort, createNetworkAdaptation, ThroughputEstimator, STATIC_BUDGET, BASE_BUDGETS, applyDataSaver, networkTelemetry, type AdaptationSnapshot, type NetworkSignalPort } from "../../../packages/network-adaptation/src";

const MB = 1024 * 1024;

describe("controller", () => {
  it("starts UNKNOWN with NO_SIGNAL and a budget no larger than MODERATE when the port knows nothing", () => {
    const a = createNetworkAdaptation({ port: createManualPort() });
    const s = a.snapshot();
    expect(s).toMatchObject({ enabled: true, connection: "UNKNOWN", source: "NO_SIGNAL", dataSaver: false });
    expect(s.budget).toEqual(BASE_BUDGETS.UNKNOWN);
    expect(s.budget.chunkBytes).toBeLessThanOrEqual(BASE_BUDGETS.MODERATE.chunkBytes);
    a.dispose();
  });
  it("is lazy: the port is not touched until the first snapshot or subscribe, and dispose unsubscribes", () => {
    const port = createManualPort(); const a = createNetworkAdaptation({ port });
    expect(port.listenerCount).toBe(0);
    a.snapshot(); expect(port.listenerCount).toBe(1);
    a.dispose(); expect(port.listenerCount).toBe(0);
  });
  it("follows signals and notifies only on change", () => {
    const port = createManualPort({ connected: true }); const a = createNetworkAdaptation({ port }); const seen: AdaptationSnapshot[] = [];
    a.subscribe((s) => seen.push(s));
    port.emit({ connected: true, linkType: "wifi" }); // still UNKNOWN: no notification
    expect(seen).toHaveLength(0);
    port.emit({ connected: false }); expect(seen.map((s) => s.connection)).toEqual(["OFFLINE"]);
    expect(a.snapshot().budget.transfersAllowed).toBe(false);
    port.emit({ connected: true, effectiveType: "3g" }); expect(seen.map((s) => s.connection)).toEqual(["OFFLINE", "MODERATE"]);
    port.emit({ connected: true, effectiveType: "3g", saveData: true }); expect(seen.at(-1)?.dataSaver).toBe(true);
    expect(seen.at(-1)?.budget).toEqual(applyDataSaver(BASE_BUDGETS.MODERATE));
  });
  it("kill switch off: STATIC_BUDGET, UNKNOWN, enabled false, port never subscribed; turning it on again works", () => {
    let on = false; const port = createManualPort({ connected: false }); const a = createNetworkAdaptation({ port, isEnabled: () => on });
    const s = a.snapshot();
    expect(s).toMatchObject({ enabled: false, connection: "UNKNOWN", source: "DISABLED", budget: STATIC_BUDGET });
    expect(port.listenerCount).toBe(0);
    const seen: AdaptationSnapshot[] = []; a.subscribe((x) => seen.push(x));
    on = true; a.refresh();
    expect(seen.at(-1)).toMatchObject({ enabled: true, connection: "OFFLINE" }); expect(port.listenerCount).toBe(1);
    on = false; a.refresh(); expect(seen.at(-1)?.enabled).toBe(false);
  });
  it("a throwing flag lookup leaves it enabled (default ON)", () => {
    const a = createNetworkAdaptation({ port: createManualPort({ connected: false }), isEnabled: () => { throw new Error("flag service down"); } });
    expect(a.snapshot().enabled).toBe(true);
  });
  it("preference: DATA_SAVER forces saver, FULL overrides platform hints", () => {
    let pref: "AUTO" | "DATA_SAVER" | "FULL" = "AUTO"; const port = createManualPort({ connected: true, effectiveType: "3g", saveData: true });
    const a = createNetworkAdaptation({ port, preference: () => pref });
    expect(a.snapshot().dataSaver).toBe(true);
    pref = "FULL"; a.refresh(); expect(a.snapshot().dataSaver).toBe(false);
    pref = "DATA_SAVER"; port.emit({ connected: true, effectiveType: "3g" }); expect(a.snapshot().dataSaver).toBe(true);
  });
  it("measured transfers lift UNKNOWN to FAST and sink it to SLOW", () => {
    let t = 0; const est = new ThroughputEstimator(() => t); const port = createManualPort({ connected: true, linkType: "wifi" });
    const a = createNetworkAdaptation({ port, estimator: est });
    expect(a.snapshot().connection).toBe("UNKNOWN");
    for (let i = 0; i < 3; i++) a.recordTransfer({ bytes: MB, ms: 500, ok: true });
    expect(a.snapshot()).toMatchObject({ connection: "FAST", source: "MEASURED" });
    for (let i = 0; i < 12; i++) a.recordTransfer({ bytes: MB, ms: 60_000, ok: true });
    expect(a.snapshot().connection).toBe("SLOW");
    t += 10 * 60_000; a.refresh(); expect(a.snapshot()).toMatchObject({ connection: "UNKNOWN", source: "PLATFORM" }); // measurement expired
  });
  it("failed transfers are not measurements; offline ignores measurements", () => {
    const port = createManualPort({ connected: false }); const a = createNetworkAdaptation({ port });
    for (let i = 0; i < 5; i++) a.recordTransfer({ bytes: MB, ms: 10, ok: true });
    expect(a.snapshot().connection).toBe("OFFLINE");
    const b = createNetworkAdaptation({ port: createManualPort({ connected: true }) });
    for (let i = 0; i < 5; i++) b.recordTransfer({ bytes: MB, ms: 10, ok: false });
    expect(b.snapshot().connection).toBe("UNKNOWN");
  });
  it("a broken or hostile port yields UNKNOWN and never throws", () => {
    const throwing: NetworkSignalPort = { read() { throw new Error("x"); }, subscribe() { throw new Error("y"); } };
    const a = createNetworkAdaptation({ port: throwing });
    expect(() => a.snapshot()).not.toThrow(); expect(a.snapshot().connection).toBe("UNKNOWN");
    const hostile: NetworkSignalPort = { read: () => ({ connected: true, effectiveType: "warp", downlinkMbps: 1e12, ssid: "x" } as never), subscribe: () => () => undefined };
    expect(createNetworkAdaptation({ port: hostile }).snapshot().connection).toBe("UNKNOWN");
  });
  it("a throwing listener does not stop the others; unsubscribe works; dispose silences everything", () => {
    const port = createManualPort({ connected: true }); const a = createNetworkAdaptation({ port }); const ok = jest.fn();
    a.subscribe(() => { throw new Error("x"); }); const un = a.subscribe(ok);
    port.emit({ connected: false }); expect(ok).toHaveBeenCalledTimes(1);
    un(); port.emit({ connected: true, effectiveType: "3g" }); expect(ok).toHaveBeenCalledTimes(1);
    a.dispose(); port.emit({ connected: false }); expect(ok).toHaveBeenCalledTimes(1);
  });
  it("telemetry is enums and booleans only", () => {
    const a = createNetworkAdaptation({ port: createManualPort({ connected: true, effectiveType: "3g", metered: true, linkType: "cellular" }) });
    const t = networkTelemetry(a.snapshot());
    expect(Object.keys(t).sort()).toEqual(["connection", "dataSaver", "enabled", "metered", "source"]);
    for (const v of Object.values(t)) expect(["string", "boolean"].includes(typeof v) || v === null).toBe(true);
    expect(JSON.stringify(t)).toBe('{"enabled":true,"connection":"MODERATE","dataSaver":true,"metered":true,"source":"PLATFORM"}');
  });
});
