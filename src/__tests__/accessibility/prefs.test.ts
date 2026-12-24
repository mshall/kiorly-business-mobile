import { DEFAULT_A11Y_PREFS, normalizePrefs, fallbackPrefsPort, createMediaQueryPrefsPort, resolvePrefs, motionDuration, type A11yPrefsPort } from "../../../packages/accessibility/src";

describe("normalizePrefs", () => {
  it("defaults are conservative and unknown means off", () => {
    expect(DEFAULT_A11Y_PREFS).toEqual({ reduceMotion: false, reduceTransparency: false, screenReader: false, boldText: false, highContrast: false, fontScale: 1 });
    expect(normalizePrefs(undefined)).toEqual(DEFAULT_A11Y_PREFS); expect(normalizePrefs("x")).toEqual(DEFAULT_A11Y_PREFS); expect(normalizePrefs(null)).toEqual(DEFAULT_A11Y_PREFS);
  });
  it("takes only booleans for flags and clamps font scale to 0.5 to 4", () => {
    expect(normalizePrefs({ reduceMotion: true, screenReader: "yes", fontScale: 9, boldText: 1 })).toEqual({ ...DEFAULT_A11Y_PREFS, reduceMotion: true, fontScale: 4 });
    expect(normalizePrefs({ fontScale: 0 }).fontScale).toBe(0.5); expect(normalizePrefs({ fontScale: Number.NaN }).fontScale).toBe(1); expect(normalizePrefs({ fontScale: 1.25 }).fontScale).toBe(1.25);
  });
  it("ignores unknown keys", () => { expect(Object.keys(normalizePrefs({ evil: 1, reduceMotion: true })).sort()).toEqual(Object.keys(DEFAULT_A11Y_PREFS).sort()); });
});

describe("ports", () => {
  it("the fallback port reports nothing known", async () => { expect(await fallbackPrefsPort.read()).toEqual({}); });
  it("media-query port maps prefers-* queries", async () => {
    const asked: string[] = [];
    const port = createMediaQueryPrefsPort((q) => { asked.push(q); return { matches: q.includes("reduced-motion") || q.includes("contrast: more") }; });
    expect(await port.read()).toEqual({ reduceMotion: true, highContrast: true, reduceTransparency: false });
    expect(asked.sort()).toEqual(["(prefers-contrast: more)", "(prefers-reduced-motion: reduce)", "(prefers-reduced-transparency: reduce)"]);
  });
  it("media-query port without matchMedia is the fallback", async () => { expect(await createMediaQueryPrefsPort(undefined).read()).toEqual({}); });
  it("media-query port survives a throwing matchMedia", async () => { expect(await createMediaQueryPrefsPort(() => { throw new Error("no"); }).read()).toEqual({}); });
  it("subscribe forwards change events and unsubscribes", () => {
    const handlers: Record<string, () => void> = {}; const removed: string[] = [];
    const mk = (q: string) => ({ matches: true, addEventListener: (_: string, h: () => void) => { handlers[q] = h; }, removeEventListener: (_: string) => { removed.push(q); } });
    const port = createMediaQueryPrefsPort(mk); const seen: unknown[] = [];
    const off = port.subscribe!((p) => seen.push(p)); Object.values(handlers)[0]!(); expect(seen).toHaveLength(1); off(); expect(removed).toHaveLength(3);
  });
});

describe("resolvePrefs", () => {
  it("merges the port answer over the defaults", async () => {
    const port: A11yPrefsPort = { read: async () => ({ reduceMotion: true, fontScale: 1.5 }) };
    expect(await resolvePrefs(port)).toEqual({ prefs: { ...DEFAULT_A11Y_PREFS, reduceMotion: true, fontScale: 1.5 }, source: "port" });
  });
  it("a failing port never throws and yields defaults", async () => {
    expect(await resolvePrefs({ read: async () => { throw new Error("native"); } })).toEqual({ prefs: DEFAULT_A11Y_PREFS, source: "fallback" });
    expect(await resolvePrefs(undefined)).toEqual({ prefs: DEFAULT_A11Y_PREFS, source: "fallback" });
  });
  it("the kill switch off means the port is not even read", async () => {
    let called = false; const port: A11yPrefsPort = { read: async () => { called = true; return { reduceMotion: true }; } };
    expect(await resolvePrefs(port, { enabled: false })).toEqual({ prefs: DEFAULT_A11Y_PREFS, source: "disabled" }); expect(called).toBe(false);
  });
});

describe("motionDuration", () => {
  it("is zero under reduce motion and unchanged otherwise", () => {
    expect(motionDuration(300, { ...DEFAULT_A11Y_PREFS, reduceMotion: true })).toBe(0);
    expect(motionDuration(300, DEFAULT_A11Y_PREFS)).toBe(300);
    expect(motionDuration(-5, DEFAULT_A11Y_PREFS)).toBe(0); expect(motionDuration(Number.NaN, DEFAULT_A11Y_PREFS)).toBe(0);
  });
});
