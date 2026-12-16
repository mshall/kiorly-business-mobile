import { restoreLang, setLanguageFlags, validChoice, selectableLangs, LANGS, AUTONYM, toLang, legacyLang, isRtlLang, systemChoice, type Lang } from "@/i18n/lang/languages";
import { LEGACY_KEY, PREF_KEY, parseStored, readPreference, writePreference, type PrefIO } from "@/i18n/lang/pref";
import { MARKER_KEY, createSwitcher, directionChanges, markerState, parseMarker, planSwitch, isSafeRestoreRoute, type IO } from "@/i18n/lang/switch";

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init)); const writes: string[] = [];
  const io: PrefIO = { get: async (k) => m.get(k) ?? null, set: async (k, v) => { writes.push(k); m.set(k, v); }, now: () => 1_000 };
  return { m, io, writes };
};
const allOn = () => setLanguageFlags({ fr: true, es: true });
const allOff = () => { setLanguageFlags({ fr: false, es: false }); };
afterEach(allOff);

describe("languages: four autonyms, no flags, direction", () => {
  it("fixed order and autonyms", () => {
    expect(LANGS).toEqual(["ar", "en", "fr", "es"]);
    expect(LANGS.map((l) => AUTONYM[l])).toEqual(["العربية", "English", "Français", "Español"]);
    for (const l of LANGS) expect(AUTONYM[l]).not.toMatch(/[\u{1F1E6}-\u{1F1FF}\u{1F3F4}]/u); // no regional-indicator (flag) characters
  });
  it("only Arabic is right-to-left; fr and es never flip the layout", () => {
    expect(LANGS.filter((l) => isRtlLang(l))).toEqual(["ar"]);
    expect(directionChanges(false, "fr")).toBe(false); expect(directionChanges(false, "es")).toBe(false); expect(directionChanges(false, "en")).toBe(false);
    expect(directionChanges(true, "fr")).toBe(true); expect(directionChanges(false, "ar")).toBe(true); expect(directionChanges(true, "ar")).toBe(false);
  });
  it("region tags map onto the four; legacy consumers see fr and es as en", () => {
    expect(toLang("fr-CA")).toBe("fr"); expect(toLang("es_MX")).toBe("es"); expect(toLang("ar-SA")).toBe("ar"); expect(toLang("de")).toBe("ar"); expect(toLang(null)).toBe("ar");
    expect(legacyLang("fr")).toBe("en"); expect(legacyLang("es")).toBe("en"); expect(legacyLang("ar")).toBe("ar"); expect(legacyLang("en")).toBe("en");
  });
  it("fr and es are OFF by default (fail closed) and selectable only when their flag is on", () => {
    expect(selectableLangs()).toEqual(["ar", "en"]);
    setLanguageFlags({ fr: true }); expect(selectableLangs()).toEqual(["ar", "en", "fr"]);
    allOn(); expect(selectableLangs()).toEqual(["ar", "en", "fr", "es"]);
  });
});

describe("restore matrix (all four, corrupted, missing, unsupported)", () => {
  it("flags ON: every language restores", () => {
    allOn();
    for (const l of LANGS) expect(restoreLang(l).lang).toBe(l);
    expect(restoreLang("fr-CA").lang).toBe("fr");
  });
  it("flags OFF: ar and en restore, fr and es fall to Arabic without throwing", () => {
    expect(restoreLang("ar").lang).toBe("ar"); expect(restoreLang("en").lang).toBe("en");
    expect(restoreLang("fr").lang).toBe("ar"); expect(restoreLang("es").lang).toBe("ar");
  });
  it.each([["null", null], ["undefined", undefined], ["empty", ""], ["blank", " "], ["xx", "xx"], ["de", "de"], ["proto", "__proto__"], ["path", "../../etc"], ["script", "<script>"], ["huge", "x".repeat(5000)], ["number", 42], ["object", {}], ["array", []], ["nul", "fr\u0000"]] as [string, unknown][])("unsafe or unknown saved value (%s) never throws and falls back to Arabic", (_n, v) => {
    allOn();
    expect(() => restoreLang(v)).not.toThrow();
    expect(restoreLang(v).lang).toBe("ar");
  });
  it("a new install follows an OS French or Spanish only when that language is on; everything else stays Arabic-first", () => {
    expect(restoreLang(null, ["fr-FR"]).lang).toBe("ar");
    allOn();
    expect(restoreLang(null, ["fr-FR", "en-US"]).lang).toBe("fr");
    expect(restoreLang(null, ["es-MX"]).lang).toBe("es");
    expect(restoreLang(null, ["en-GB"]).lang).toBe("ar");
    expect(restoreLang(null, ["de-DE", "fr-FR"]).lang).toBe("fr"); // tags that map to none of the four are skipped
    expect(systemChoice(["en-US"])).toEqual([]);
  });
  it("only a selectable language may be saved", () => {
    expect(validChoice("fr")).toBeNull(); allOn();
    expect(validChoice("fr")).toBe("fr"); expect(validChoice("de")).toBeNull(); expect(validChoice({})).toBeNull();
  });
});

describe("kw-lang migrated into the shared preference model", () => {
  it("upgrade: an old install with kw-lang=en or ar keeps it, is copied to the new record, and the old key is not deleted", async () => {
    for (const old of ["ar", "en"] as const) {
      const s = store({ [LEGACY_KEY]: old });
      expect(await readPreference(s.io)).toBe(old);
      expect(JSON.parse(s.m.get(PREF_KEY)!)).toMatchObject({ v: 1, lang: old });
      expect(s.m.get(LEGACY_KEY)).toBe(old);
      // second start: nothing is rewritten
      s.writes.length = 0; expect(await readPreference(s.io)).toBe(old); expect(s.writes).toEqual([]);
    }
  });
  it("all four round-trip through the new record; the legacy mirror is en for fr and es (an older build still opens)", async () => {
    allOn();
    for (const l of LANGS) {
      const s = store(); await writePreference(s.io, l);
      expect(await readPreference(s.io)).toBe(l); expect(restoreLang(await readPreference(s.io)).lang).toBe(l);
      expect(s.m.get(LEGACY_KEY)).toBe(l === "ar" ? "ar" : "en");
    }
  });
  it("no duplicate writes: saving the same language twice writes nothing the second time", async () => {
    const s = store(); await writePreference(s.io, "fr"); s.writes.length = 0;
    await writePreference(s.io, "fr"); expect(s.writes).toEqual([]);
  });
  it("downgrade then upgrade: if an older build changed kw-lang afterwards, the newer legacy value wins", async () => {
    const s = store(); await writePreference(s.io, "fr"); // record fr, mirror en
    s.m.set(LEGACY_KEY, "ar"); // an older build switched to Arabic
    expect(await readPreference(s.io)).toBe("ar");
    expect(JSON.parse(s.m.get(PREF_KEY)!).lang).toBe("ar");
  });
  it("a saved fr while the flag is off is kept in storage, not erased, and comes back when the flag is on", async () => {
    const s = store(); await writePreference(s.io, "fr");
    expect(restoreLang(await readPreference(s.io)).lang).toBe("ar");
    expect(JSON.parse(s.m.get(PREF_KEY)!).lang).toBe("fr");
    allOn(); expect(restoreLang(await readPreference(s.io)).lang).toBe("fr");
  });
  it.each([["open brace", "{"], ["no lang", "{\"v\":1}"], ["future version", "{\"v\":2,\"lang\":\"fr\"}"], ["numeric lang", "{\"v\":1,\"lang\":5}"], ["null", "null"], ["array", "[]"], ["nul", "\u0000"], ["huge", "x".repeat(900)], ["long lang", "{\"v\":1,\"lang\":\"" + "y".repeat(100) + "\"}"]])("corrupted record (%s) is ignored", async (_n, raw) => {
    const s = store({ [PREF_KEY]: raw, [LEGACY_KEY]: "en" });
    expect(await readPreference(s.io)).toBe("en");
    const s2 = store({ [PREF_KEY]: raw });
    expect(restoreLang(await readPreference(s2.io)).lang).toBe("ar");
  });
  it("a corrupted legacy value never overrides a good record", async () => {
    const s = store({ [PREF_KEY]: JSON.stringify({ v: 1, lang: "en", at: 1 }), [LEGACY_KEY]: "???" });
    expect(await readPreference(s.io)).toBe("en");
  });
  it("storage failures never throw", async () => {
    const bad: PrefIO = { get: async () => { throw new Error("disk"); }, set: async () => { throw new Error("disk"); }, now: () => 0 };
    await expect(readPreference(bad)).resolves.toBeNull(); await expect(writePreference(bad, "fr")).resolves.toBeUndefined();
    expect(parseStored(undefined)).toBeNull();
  });
});

// ---- transitions ----
function rig(opts: { native?: boolean; rtl?: boolean; start?: Lang; reload?: boolean } = {}) {
  const m = new Map<string, string>(); const log: string[] = [];
  let rtl = opts.rtl ?? false; let cur: Lang = opts.start ?? (rtl ? "ar" : "en"); let t = 1_000_000; let id = 0; let reloadOk = opts.reload ?? true;
  const prefio: PrefIO = { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, now: () => t };
  const io: IO = {
    native: opts.native ?? true,
    get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); log.push(`set:${k}`); }, remove: async (k) => { m.delete(k); log.push(`rm:${k}`); },
    readPref: () => readPreference(prefio), writePref: async (l) => { log.push(`pref:${l}`); await writePreference(prefio, l); },
    nativeIsRtl: () => rtl, forceRtl: (r) => { log.push(`forceRtl:${r}`); rtl = r; },
    changeLanguage: async (l) => { log.push(`lang:${l}`); cur = l; }, current: () => cur,
    reload: async () => { log.push("reload"); return reloadOk; }, now: () => t, newId: () => `id${++id}`,
  };
  return { io, m, log, sw: createSwitcher(io), setRtl: (v: boolean) => { rtl = v; }, advance: (ms: number) => { t += ms; }, setReload: (v: boolean) => { reloadOk = v; } };
}

describe("language transitions", () => {
  beforeEach(allOn);
  it("planSwitch: LTR <-> LTR needs no restart, Arabic <-> Latin does, disabled and busy are refused before acting", () => {
    expect(planSwitch({ current: "en", target: "fr", nativeIsRtl: false, native: true, blockers: 0 })).toEqual({ kind: "inplace" });
    expect(planSwitch({ current: "fr", target: "es", nativeIsRtl: false, native: true, blockers: 0 })).toEqual({ kind: "inplace" });
    expect(planSwitch({ current: "es", target: "en", nativeIsRtl: false, native: true, blockers: 5 })).toEqual({ kind: "inplace" });
    expect(planSwitch({ current: "en", target: "ar", nativeIsRtl: false, native: true, blockers: 0 })).toEqual({ kind: "restart" });
    expect(planSwitch({ current: "ar", target: "fr", nativeIsRtl: true, native: true, blockers: 0 })).toEqual({ kind: "restart" });
    expect(planSwitch({ current: "en", target: "ar", nativeIsRtl: false, native: false, blockers: 0 })).toEqual({ kind: "inplace" }); // web: dir attribute, no restart
    expect(planSwitch({ current: "en", target: "ar", nativeIsRtl: false, native: true, blockers: 1 })).toEqual({ kind: "refuse", reason: "busy" });
    expect(planSwitch({ current: "en", target: "de", nativeIsRtl: false, native: true, blockers: 0 })).toEqual({ kind: "refuse", reason: "disabled" });
    expect(planSwitch({ current: "fr", target: "fr", nativeIsRtl: false, native: true, blockers: 0 })).toEqual({ kind: "noop" });
    allOff(); expect(planSwitch({ current: "en", target: "fr", nativeIsRtl: false, native: true, blockers: 0 })).toEqual({ kind: "refuse", reason: "disabled" });
  });
  it("en -> fr -> es -> en: no reload, no marker, no forceRTL, exactly one preference write per change", async () => {
    const r = rig({ start: "en" });
    for (const to of ["fr", "es", "en"] as const) {
      const res = await r.sw.setLanguage(to);
      expect(res).toEqual({ ok: true, lang: to, changed: true, restarting: false, needsManualRestart: false });
    }
    expect(r.log.filter((x) => x === "reload" || x.startsWith("forceRtl"))).toEqual([]);
    expect(r.m.has(MARKER_KEY)).toBe(false);
    expect(r.log.filter((x) => x.startsWith("pref:"))).toEqual(["pref:fr", "pref:es", "pref:en"]);
  });
  it("en -> ar: marker first, preference once, forceRTL(true), then one guarded reload", async () => {
    const r = rig({ start: "en" });
    const res = await r.sw.setLanguage("ar");
    expect(res).toMatchObject({ ok: true, restarting: true });
    expect(r.log).toEqual(["set:" + MARKER_KEY, "pref:ar", "forceRtl:true", "lang:ar", "reload"]);
  });
  it("ar -> fr is the reverse: forceRTL(false); no reload available means a manual-restart notice, not a loop", async () => {
    const r = rig({ start: "ar", rtl: true, reload: false });
    const res = await r.sw.setLanguage("fr");
    expect(res).toMatchObject({ ok: true, restarting: false, needsManualRestart: true });
    expect(r.log).toContain("forceRtl:false");
    expect(r.log.filter((x) => x === "reload")).toHaveLength(1);
  });
  it("two quick taps on the same language share one switch (no duplicate write or reload)", async () => {
    const r = rig({ start: "en" });
    const [a, b] = await Promise.all([r.sw.setLanguage("ar"), r.sw.setLanguage("ar")]);
    expect(a).toEqual(b);
    expect(r.log.filter((x) => x === "reload")).toHaveLength(1);
    expect(r.log.filter((x) => x === "pref:ar")).toHaveLength(1);
  });
  it("different quick taps are serialised, last one wins", async () => {
    const r = rig({ start: "en" });
    await Promise.all([r.sw.setLanguage("fr"), r.sw.setLanguage("es")]);
    expect(await readPreference({ get: async (k) => r.m.get(k) ?? null, set: async () => {}, now: () => 0 })).toBe("es");
  });
  it("a blocking flow (payment, OTP, upload, approval) refuses a restarting switch before it acts, and allows an in-place one", async () => {
    const r = rig({ start: "en" });
    const release = r.sw.blockSwitch("pay");
    expect(await r.sw.setLanguage("ar")).toEqual({ ok: false, reason: "busy" });
    expect(r.log).toEqual([]); expect(r.m.size).toBe(0);
    expect(await r.sw.setLanguage("fr")).toMatchObject({ ok: true, restarting: false });
    release(); release(); // releasing twice is harmless
    expect(r.sw.blockerCount()).toBe(0);
    expect(await r.sw.setLanguage("ar")).toMatchObject({ ok: true });
  });
  it("kill after the marker but before the preference: next start abandons the switch (nothing half-applied)", async () => {
    const r = rig({ start: "ar", rtl: true });
    r.m.set(MARKER_KEY, JSON.stringify({ v: 1, id: "x", from: "ar", to: "en", at: 1_000_000, attempts: 0 }));
    const rec = await r.sw.reconcile();
    expect(rec.state).toBe("aborted"); expect(r.m.has(MARKER_KEY)).toBe(false); expect(r.log).not.toContain("reload");
  });
  it("kill after the preference but before the direction stuck: resume forces RTL and reloads, then gives up after two attempts", async () => {
    const r = rig({ start: "en", rtl: false });
    await writePreference({ get: r.io.get, set: r.io.set, now: () => 1 }, "ar"); r.log.length = 0;
    r.m.set(MARKER_KEY, JSON.stringify({ v: 1, id: "x", from: "en", to: "ar", at: 1_000_000, attempts: 0, route: "/more/settings" }));
    expect((await r.sw.reconcile()).state).toBe("resume");
    expect(r.log).toEqual(["set:" + MARKER_KEY, "forceRtl:true", "reload"]);
    r.setRtl(false); // the direction did not stick
    expect((await r.sw.reconcile()).state).toBe("resume");
    r.setRtl(false);
    expect((await r.sw.reconcile()).state).toBe("gave-up"); // never loops
    expect(r.m.has(MARKER_KEY)).toBe(false);
  });
  it("completed switch: the safe route is reopened exactly once; unsafe routes and stale markers are dropped", async () => {
    const r = rig({ start: "ar", rtl: true });
    await writePreference({ get: r.io.get, set: r.io.set, now: () => 1 }, "ar");
    r.m.set(MARKER_KEY, JSON.stringify({ v: 1, id: "x", from: "en", to: "ar", at: 1_000_000, attempts: 1, route: "/more/settings", transient: { note: "draft" } }));
    const first = await r.sw.reconcile();
    expect(first).toMatchObject({ state: "complete", route: "/more/settings", transient: { note: "draft" } });
    expect((await r.sw.reconcile()).state).toBe("none"); // consumed once
    r.m.set(MARKER_KEY, JSON.stringify({ v: 1, id: "y", from: "en", to: "ar", at: 1_000_000, attempts: 1 }));
    r.advance(11 * 60_000);
    expect((await r.sw.reconcile()).state).toBe("stale");
  });
  it("route safety and marker parsing", () => {
    expect(isSafeRestoreRoute("/more/settings")).toBe(true);
    for (const bad of ["//evil.com", "/pay/confirm", "/auth/callback", "/a?x=1", "http://x", "/otp", "/sign-in", "/a#b", 5, null, "x".repeat(300)]) expect(isSafeRestoreRoute(bad)).toBe(false);
    expect(parseMarker("{")).toBeNull(); expect(parseMarker(JSON.stringify({ v: 1, id: "a", from: "en", to: "xx", at: 1 }))).toBeNull();
    expect(markerState(null, "ar", true, 0)).toBe("none");
  });
  it("reconcile never throws on storage errors", async () => {
    const r = rig();
    const broken = createSwitcher({ ...r.io, get: async () => { throw new Error("disk"); } });
    await expect(broken.reconcile()).resolves.toMatchObject({ state: "none" });
  });
});
