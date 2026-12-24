import { classifyConnection, declaredClass, classFromKbps, ThroughputEstimator, MIN_SAMPLES, SAMPLE_MAX_AGE_MS, sanitizeSignal, type RawNetworkSignal } from "../../../packages/network-adaptation/src";

const sig = (s: Partial<RawNetworkSignal> & { connected?: boolean | null }): RawNetworkSignal => ({ connected: true, ...s });

describe("classification: absence of information is UNKNOWN, never FAST", () => {
  it.each([
    ["nothing known", { connected: null }],
    ["online with no quality fields (Safari, Firefox, plain navigator.onLine)", { connected: true }],
    ["wifi without measurements", { connected: true, linkType: "wifi" as const }],
    ["ethernet without measurements", { connected: true, linkType: "ethernet" as const }],
    ["reachable true only", { connected: true, internetReachable: true }],
  ])("%s -> UNKNOWN", (_n, s) => { expect(classifyConnection(s as RawNetworkSignal)).toBe("UNKNOWN"); });

  it("garbage input sanitises to UNKNOWN", () => {
    for (const bad of [undefined, null, 5, "x", [], { connected: "yes", effectiveType: "5g", downlinkMbps: NaN, rttMs: -1 }]) {
      expect(classifyConnection(sanitizeSignal(bad))).toBe("UNKNOWN");
    }
  });

  it("no input combination without a platform or measured speed is ever FAST", () => {
    const connected = [true, null]; const reach = [true, null, undefined]; const links = ["wifi", "ethernet", "cellular", "other", "unknown", undefined] as const;
    for (const c of connected) for (const r of reach) for (const l of links) {
      expect(classifyConnection({ connected: c, internetReachable: r, linkType: l })).not.toBe("FAST");
    }
  });
});

describe("offline", () => {
  it.each([
    [{ connected: false }], [{ connected: true, internetReachable: false }], [{ connected: true, linkType: "none" as const }],
  ])("%j is OFFLINE", (s) => { expect(classifyConnection(s as RawNetworkSignal)).toBe("OFFLINE"); });

  it("a measurement never overrides offline", () => { expect(classifyConnection({ connected: false }, 50_000)).toBe("OFFLINE"); });
  it("internetReachable null (unknown) is not treated as offline", () => { expect(classifyConnection({ connected: true, internetReachable: null })).toBe("UNKNOWN"); });
});

describe("declared quality", () => {
  it("web effectiveType buckets", () => {
    expect(declaredClass(sig({ effectiveType: "slow-2g" }))).toBe("SLOW");
    expect(declaredClass(sig({ effectiveType: "2g" }))).toBe("SLOW");
    expect(declaredClass(sig({ effectiveType: "3g" }))).toBe("MODERATE");
    expect(declaredClass(sig({ effectiveType: "4g" }))).toBe("MODERATE"); // top bucket alone is not proof of FAST
    expect(declaredClass(sig({ effectiveType: "4g", downlinkMbps: 10, rttMs: 50 }))).toBe("FAST");
    expect(declaredClass(sig({ effectiveType: "4g", downlinkMbps: 10 }))).toBe("MODERATE"); // missing rtt
    expect(declaredClass(sig({ effectiveType: "4g", downlinkMbps: 10, rttMs: 400 }))).toBe("MODERATE");
  });
  it("cellular generation is not a speed", () => {
    expect(declaredClass(sig({ linkType: "cellular", cellularGeneration: "2g" }))).toBe("SLOW");
    for (const g of ["3g", "4g", "5g"] as const) expect(declaredClass(sig({ linkType: "cellular", cellularGeneration: g }))).toBe("MODERATE");
  });
  it("high latency caps at SLOW whatever else is declared", () => {
    expect(declaredClass(sig({ effectiveType: "4g", downlinkMbps: 50, rttMs: 2000 }))).toBe("SLOW");
  });
  it("numbers only", () => {
    expect(declaredClass(sig({ downlinkMbps: 0.2 }))).toBe("SLOW");
    expect(declaredClass(sig({ downlinkMbps: 2 }))).toBe("MODERATE");
    expect(declaredClass(sig({ downlinkMbps: 20 }))).toBe("MODERATE"); // no rtt
    expect(declaredClass(sig({ downlinkMbps: 20, rttMs: 40 }))).toBe("FAST");
  });
});

describe("measured throughput", () => {
  it("thresholds", () => {
    expect(classFromKbps(100)).toBe("SLOW"); expect(classFromKbps(399)).toBe("SLOW"); expect(classFromKbps(400)).toBe("MODERATE");
    expect(classFromKbps(3999)).toBe("MODERATE"); expect(classFromKbps(4000)).toBe("FAST"); expect(classFromKbps(NaN)).toBe("UNKNOWN");
  });
  it("replaces UNKNOWN and MODERATE, but never lifts a platform-declared SLOW", () => {
    expect(classifyConnection(sig({}), 8000)).toBe("FAST");
    expect(classifyConnection(sig({ effectiveType: "3g" }), 8000)).toBe("FAST");
    expect(classifyConnection(sig({ effectiveType: "4g", downlinkMbps: 20, rttMs: 20 }), 100)).toBe("SLOW");
    expect(classifyConnection(sig({ effectiveType: "2g" }), 8000)).toBe("SLOW");
  });
  it("null measurement changes nothing", () => { expect(classifyConnection(sig({}), null)).toBe("UNKNOWN"); });
});

describe("ThroughputEstimator", () => {
  const mk = () => { let t = 0; const e = new ThroughputEstimator(() => t); return { e, advance: (ms: number) => { t += ms; } }; };
  const MB = 1024 * 1024;

  it("needs enough samples before it speaks", () => {
    const { e } = mk();
    for (let i = 0; i < MIN_SAMPLES - 1; i++) { expect(e.record({ bytes: MB, ms: 1000 })).toBe(true); expect(e.kbps()).toBeNull(); }
    e.record({ bytes: MB, ms: 1000 });
    expect(e.kbps()).toBeCloseTo((MB * 8) / 1000, 5);
  });
  it("ignores tiny, instant, negative and non-finite samples", () => {
    const { e } = mk();
    for (const s of [{ bytes: 100, ms: 10 }, { bytes: MB, ms: 0 }, { bytes: MB, ms: -5 }, { bytes: NaN, ms: 5 }, { bytes: MB, ms: Infinity }, { bytes: -MB, ms: 10 }]) expect(e.record(s)).toBe(false);
    expect(e.kbps()).toBeNull();
  });
  it("old samples expire and are not blended with new ones", () => {
    const { e, advance } = mk();
    for (let i = 0; i < 5; i++) e.record({ bytes: MB, ms: 100 }); // very fast
    expect(e.kbps()).not.toBeNull();
    advance(SAMPLE_MAX_AGE_MS + 1);
    expect(e.kbps()).toBeNull();
    for (let i = 0; i < MIN_SAMPLES; i++) e.record({ bytes: MB, ms: 100_000 }); // now very slow
    expect(e.kbps()).toBeLessThan(200);
  });
  it("moves toward recent samples", () => {
    const { e } = mk();
    for (let i = 0; i < 3; i++) e.record({ bytes: MB, ms: 100 });
    const fast = e.kbps()!;
    for (let i = 0; i < 6; i++) e.record({ bytes: MB, ms: 10_000 });
    expect(e.kbps()!).toBeLessThan(fast / 5);
  });
  it("reset clears", () => { const { e } = mk(); for (let i = 0; i < 4; i++) e.record({ bytes: MB, ms: 100 }); e.reset(); expect(e.kbps()).toBeNull(); });
});
