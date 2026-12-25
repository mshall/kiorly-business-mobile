import { formatEstimateText, positionAheadText, stateLabel, createAnnouncementLimiter, unsupported, UNSUPPORTED_REASONS, type QueueView } from "../../../packages/queue/src";

const mkView = (position: number, state: QueueView["state"] = "WAITING"): QueueView => ({
  ticketLabel: "D-001", state, position, estimatedWaitMinutes: 12, station: null, asOf: "2026-12-25T05:00:00.000Z", freshness: "live",
});

describe("estimates and positions in ar/en/fr/es (Latin digits, 'about' marker, non-ordinal)", () => {
  it("formatEstimateText always uses about-marker and ASCII digits, null when unknown/invalid", () => {
    expect(formatEstimateText("en", 20)).toBe("about 20 min");
    expect(formatEstimateText("ar", 20)).toContain("حوالي");
    expect(formatEstimateText("fr", 20)).toContain("environ");
    expect(formatEstimateText("es", 20)).toContain("aprox.");
    for (const l of ["ar", "en", "fr", "es"] as const) {
      const s = formatEstimateText(l, 20)!;
      expect(s).toContain("20");
      expect(s).not.toMatch(/[٠-٩۰-۹]/);
    }
    expect(formatEstimateText("en", null)).toBeNull();
    expect(formatEstimateText("en", NaN)).toBeNull();
  });

  it("positionAheadText uses N people ahead (position-1, never ordinals) and ASCII digits", () => {
    expect(positionAheadText("en", 3)).toBe("2 people ahead");
    expect(positionAheadText("en", 1)).toBe("0 people ahead");
    for (const l of ["ar", "en", "fr", "es"] as const) {
      const s = positionAheadText(l, 4)!;
      expect(s).toContain("3");
      expect(s).not.toMatch(/\b(1st|2nd|3rd)\b|[٠-٩]/);
    }
    expect(positionAheadText("en", null)).toBeNull();
  });

  it("stateLabel returns localized non-empty static labels for all 6 states in all 4 locales", () => {
    for (const l of ["ar", "en", "fr", "es"] as const) {
      for (const st of ["WAITING", "CALLED", "IN_PROGRESS", "DONE", "NO_SHOW", "CANCELLED"] as const) {
        const s = stateLabel(l, st);
        expect(typeof s).toBe("string");
        expect(s.length).toBeGreaterThan(1);
      }
    }
    expect(stateLabel("en", "WAITING")).not.toBe(stateLabel("en", "CALLED"));
  });
});

describe("rate-limited polite announcement limiter", () => {
  it("announces first update, suppresses rapid changes inside minIntervalMs, suppresses unchanged duplicates, emits after interval", () => {
    let now = 0;
    const lim = createAnnouncementLimiter({ now: () => now, minIntervalMs: 5000 });
    const first = lim.next(mkView(4), "en");
    expect(first).not.toBeNull();
    expect(lim.next(mkView(3), "en")).toBeNull(); // inside rate window -> suppressed
    expect(lim.next(mkView(3), "en")).toBeNull(); // still suppressed and not emitted later as stale duplicate? (limiter tracks pending? Spec: suppressed only inside window; unchanged after window not emitted)
    now = 6000;
    expect(lim.next(mkView(3), "en")).not.toBeNull(); // last emitted text was position 4; interval elapsed and text differs -> emits
    expect(lim.next(mkView(3), "en")).toBeNull(); // now identical to last emitted text -> suppressed
  });
});

describe("Unsupported union reasons", () => {
  it("covers exactly platform, no_native_port, kill_switch, transport_unavailable with distinct messageKeys", () => {
    expect([...UNSUPPORTED_REASONS].sort()).toEqual(["kill_switch", "no_native_port", "platform", "transport_unavailable"]);
    const mks = UNSUPPORTED_REASONS.map((r) => unsupported(r).messageKey);
    expect(new Set(mks).size).toBe(4);
    for (const r of UNSUPPORTED_REASONS) expect(unsupported(r)).toMatchObject({ supported: false, status: "unsupported", reason: r });
  });
});
