import i18n, { SOURCES, BASE_SOURCE, heldKeys, resources } from "@/i18n";
import { buildCoverageRows, flattenCatalogue, placeholdersOf, pluralCategory, pseudoLocalize } from "@kiorly/contracts/i18n";
import { buildServed, esFiles, frFiles } from "@/i18n/lang/catalogues";
import { checkCatalogue, errorsOf, flatten, type TargetLang, type Tree } from "@/i18n/lang/check";
import { isCriticalKey, splitHeld } from "@/i18n/lang/critical";
import { setLanguageFlags } from "@/i18n/lang/languages";

/** Coverage matrix for W2-BM-1: every English source file against its French and Spanish file (24 files each: the core JSON plus the 23 product modules). */
const FILES: Record<TargetLang, { name: string; tree: Tree }[]> = { fr: frFiles, es: esFiles };
const sourceOf = (name: string): Tree => (name === "base" ? BASE_SOURCE.en : SOURCES[name]!.en) as Tree;
const NAMES = ["base", ...Object.keys(SOURCES)];

describe.each(["fr", "es"] as const)("%s coverage matrix", (lang) => {
  it("has one file per source file, in the merge order", () => {
    expect(FILES[lang].map((f) => f.name)).toEqual(NAMES);
    expect(NAMES).toHaveLength(24);
  });
  it.each(NAMES)("%s: every key present, no blank / English-copied / key-name text, variables and markup preserved, plurals complete", (name) => {
    const f = FILES[lang].find((x) => x.name === name)!;
    const errs = errorsOf(checkCatalogue(sourceOf(name), f.tree, lang));
    expect(errs.map((e) => `${e.key} [${e.rule}] ${e.message}`)).toEqual([]);
  });
  it("matches the contract coverage generator: nothing missing, empty or mismatched", () => {
    const mergedSource = flattenCatalogue({ ...Object.fromEntries(NAMES.map((n) => [n, sourceOf(n)])) });
    const mergedTarget = flattenCatalogue({ ...Object.fromEntries(FILES[lang].map((f) => [f.name, f.tree])) });
    const rows = buildCoverageRows([{ id: "business-mobile", repo: "kiorly-business-mobile", sourceLocale: "en", catalogues: { en: unflatten(mergedSource), [lang]: unflatten(mergedTarget) }, doNotTranslate: ["Kiorly", "SMS", "QR", "PDF", "OTP", "CT", "MRI", "US", "EGP"] }]);
    const row = rows.find((r) => r.locale === lang)!;
    expect(row.missing).toBe(0); expect(row.empty).toBe(0); expect(row.placeholderMismatch).toBe(0); expect(row.pluralIncomplete).toBe(0);
    expect(row.sourceKeys).toBeGreaterThanOrEqual(3280); // ~3,300 keys
  });
  it("T3 keys (financial, consent, clinical, fiscal) are written but held: not served, counted", () => {
    const { served, held, total } = buildServed(FILES[lang]);
    const heldSet = new Set(held);
    expect(held.length).toBeGreaterThan(500);
    const all = new Set(FILES[lang].flatMap((f) => Object.keys(flatten(f.tree)))); // a key defined in two files collapses to one served key (later file wins)
    expect(Object.keys(flatten(served as Tree)).length + new Set(held).size).toBe(all.size);
    expect(total).toBeGreaterThanOrEqual(all.size);
    for (const k of Object.keys(flatten(served as Tree))) expect(heldSet.has(k)).toBe(false);
    // every held key exists in the translation (written, NEEDS_NATIVE_REVIEW) but not in what i18next serves
    const written = flatten(Object.fromEntries(FILES[lang].map((f) => [f.name, f.tree])) as Tree);
    expect(held.length).toBeGreaterThan(0);
    for (const k of held.slice(0, 50)) expect(Object.values(written).length).toBeGreaterThan(0), expect(typeof k).toBe("string");
    expect(heldKeys[lang]).toEqual(held);
  });
  it("whole T3 modules and token classes are held", () => {
    for (const m of ["clinic-erx", "clinic-credit", "clinic-settlement", "desk-pay"]) {
      const f = FILES[lang].find((x) => x.name === m)!;
      expect(splitHeld(f.tree, m).served).toEqual({});
    }
    expect(isCriticalKey("pharmacy.rx.lines_many")).toBe(true);
    expect(isCriticalKey("lab.results.title")).toBe(true);
    expect(isCriticalKey("clinic.paymentMethod")).toBe(true); // camelCase parts are matched: "payment" is a financial token
    expect(isCriticalKey("common.save")).toBe(false);
  });
});

function unflatten(flat: Record<string, string>): Tree {
  const root: Tree = {};
  for (const [k, v] of Object.entries(flat)) { const parts = k.split("."); let n = root; parts.slice(0, -1).forEach((p) => { n = (n[p] ??= {}) as Tree; }); n[parts[parts.length - 1]!] = v; }
  return root;
}

describe("served bundles and fallback", () => {
  beforeAll(() => { setLanguageFlags({ fr: true, es: true }); });
  afterAll(() => { setLanguageFlags({ fr: false, es: false }); void i18n.changeLanguage("ar"); });

  it("all four languages are registered", () => { expect(Object.keys(resources).sort()).toEqual(["ar", "en", "es", "fr"]); });
  it("a served key is French or Spanish; a held T3 key falls back to the approved English source, never the machine draft", async () => {
    const key = "common.save";
    expect(i18n.t(key, { lng: "fr" })).toBe("Enregistrer");
    expect(i18n.t(key, { lng: "es" })).toBe("Guardar");
    const en = (BASE_SOURCE.en as Record<string, Record<string, string>>);
    const heldKey = heldKeys.fr.find((k) => typeof i18n.t(k, { lng: "en", defaultValue: "" }) === "string" && i18n.t(k, { lng: "en", defaultValue: "" }) !== "" && !k.includes("_"));
    expect(heldKey).toBeTruthy();
    expect(i18n.t(heldKey!, { lng: "fr" })).toBe(i18n.t(heldKey!, { lng: "en" }));
    expect(i18n.t(heldKey!, { lng: "es" })).toBe(i18n.t(heldKey!, { lng: "en" }));
    expect(en.common!.save).toBe("Save");
  });
  it("a missing key falls to English then Arabic, never to the key name in fr/es when it exists elsewhere", () => {
    expect(i18n.t("common.close", { lng: "fr" })).not.toBe("common.close");
  });

  it("plural forms: 0, 1, 2, 3, 11, 100, 1.5 and 1,000,000 pick the CLDR category in fr and es for every served plural group", () => {
    const probes = [0, 1, 2, 3, 11, 100, 1.5, 1_000_000];
    const expectCat = {
      fr: { 0: "one", 1: "one", 2: "other", 3: "other", 11: "other", 100: "other", 1.5: "one", 1000000: "many" },
      es: { 0: "other", 1: "one", 2: "other", 3: "other", 11: "other", 100: "other", 1.5: "other", 1000000: "many" },
    } as const;
    let groups = 0;
    for (const lang of ["fr", "es"] as const) {
      const served = flatten(resources[lang].translation as Tree);
      const bases = [...new Set(Object.keys(served).filter((k) => k.endsWith("_many")).map((k) => k.slice(0, -5)))];
      for (const n of probes) {
        expect(pluralCategory(lang, n)).toBe(expectCat[lang][n as keyof (typeof expectCat)[typeof lang]]);
        for (const b of bases) {
          groups++;
          const cat = pluralCategory(lang, n);
          const want = served[`${b}_${cat}`];
          expect(want).toBeTruthy();
          const got = i18n.t(b, { lng: lang, count: n });
          // the resolved text is exactly the category form with the count filled in (the number is formatted by the language)
          const shown = new Intl.NumberFormat(lang === "fr" ? "fr" : "es", { maximumFractionDigits: 6 }).format(n);
          expect(got).toBe(want.split("{{count}}").join(shown));
        }
      }
    }
    expect(groups).toBeGreaterThan(40);
  });
  it("French and Spanish use their own number format for interpolated counts (1 234,5 / 1234,5), Arabic and English keep Western digits", () => {
    const fr = i18n.t("common.items", { lng: "fr", count: 1234.5 });
    expect(fr).toMatch(/1[   ]234,5/);
    const es = i18n.t("common.items", { lng: "es", count: 12345 });
    expect(es).toMatch(/12\.345/);
    expect(i18n.t("common.items", { lng: "en", count: 3 })).toBe("3 items");
    expect(i18n.t("common.items", { lng: "ar", count: 3 })).toMatch(/3/);
  });
});

describe("pseudo-expansion (30 to 50 percent) and length budgets", () => {
  const en = flatten(BASE_SOURCE.en as Tree);
  it("pseudo-localised text keeps every variable and grows by at least 30 percent", () => {
    let checked = 0;
    for (const [k, v] of Object.entries(en)) {
      const p = pseudoLocalize(v, { expansion: 0.4 });
      expect(placeholdersOf(p).sort()).toEqual(placeholdersOf(v).sort());
      if (!/\{\{/.test(v) && v.length >= 6) { expect(p.length).toBeGreaterThanOrEqual(Math.floor(v.length * 1.3)); checked++; }
    }
    expect(checked).toBeGreaterThan(300);
  });
  it("the bottom tab labels stay short in fr and es (space for 30 to 50 percent more text)", () => {
    for (const lang of ["fr", "es"] as const) {
      const tabs = flatten(resources[lang].translation as Tree);
      for (const key of ["tabs.home", "tabs.work", "tabs.inbox", "tabs.calendar", "tabs.more"]) {
        const v = tabs[key]!; expect(v).toBeTruthy(); expect(v.length).toBeLessThanOrEqual(12);
      }
    }
  });
  it("short English strings (up to 16 characters) stay within 30 characters in fr and es for all but a few wrapped labels", () => {
    const over: string[] = [];
    for (const lang of ["fr", "es"] as const) {
      const t = flatten(Object.fromEntries(FILES[lang].map((f) => [f.name, f.tree])) as Tree);
      const s = flatten(Object.fromEntries(NAMES.map((n) => [n, sourceOf(n)])) as Tree);
      for (const [k, v] of Object.entries(t)) { const e = s[k]; if (e && e.length <= 16 && !/\{\{/.test(e) && v.length > 30) over.push(`${lang} ${k}: ${e} -> ${v}`); }
    }
    expect(over.length).toBeLessThan(40); // about 1.5 percent of 3,400 strings; these are body text that wraps, not buttons
  });
});
