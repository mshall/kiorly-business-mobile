import { A11Y_LOCALES, A11Y_STRING_KEYS, A11Y_STRINGS, STRING_REVIEW_STATUS, a11yString, joinLabelParts, isRtlLocale } from "../../../packages/accessibility/src";

describe("strings in four languages", () => {
  it("every key exists in ar, en, fr and es and no value is empty", () => {
    expect([...A11Y_LOCALES]).toEqual(["ar", "en", "fr", "es"]);
    for (const l of A11Y_LOCALES) { expect(Object.keys(A11Y_STRINGS[l]).sort()).toEqual([...A11Y_STRING_KEYS].sort()); for (const k of A11Y_STRING_KEYS) expect(A11Y_STRINGS[l][k].trim().length).toBeGreaterThan(0); }
  });
  it("placeholders agree across languages", () => {
    const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(",");
    for (const k of A11Y_STRING_KEYS) for (const l of A11Y_LOCALES) expect(ph(A11Y_STRINGS[l][k])).toBe(ph(A11Y_STRINGS.en[k]));
  });
  it("Arabic strings contain Arabic script, Latin ones do not contain Arabic", () => {
    for (const k of A11Y_STRING_KEYS) { expect(/[\u0600-\u06FF]/.test(A11Y_STRINGS.ar[k])).toBe(true); for (const l of ["en", "fr", "es"] as const) expect(/[\u0600-\u06FF]/.test(A11Y_STRINGS[l][k])).toBe(false); }
  });
  it("fr and es are MACHINE_DRAFT, ar and en are drafts awaiting review", () => { expect(STRING_REVIEW_STATUS).toEqual({ ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" }); });
  it("no string claims legal or clinical effect", () => {
    for (const l of A11Y_LOCALES) for (const k of A11Y_STRING_KEYS) expect(A11Y_STRINGS[l][k]).not.toMatch(/\b(legal|legally|binding|diagnos|treat)/i);
  });
  it("no legacy brand word in any string", () => { const w = ["kio", "rex"].join(""); for (const l of A11Y_LOCALES) for (const k of A11Y_STRING_KEYS) expect(A11Y_STRINGS[l][k].toLowerCase()).not.toContain(w); });
});

describe("a11yString", () => {
  it("fills named placeholders", () => { expect(a11yString("en", "progress", { current: 2, total: 5 })).toBe("Step 2 of 5"); });
  it("a missing parameter becomes empty, never the literal placeholder", () => { expect(a11yString("en", "progress", { current: 2 })).toBe("Step 2 of "); });
  it("unknown locale falls back to English, unknown key returns the key", () => { expect(a11yString("de" as never, "loading")).toBe(A11Y_STRINGS.en.loading); expect(a11yString("en", "nope" as never)).toBe("nope"); });
  it("Latin digits by default in Arabic, Arabic-Indic digits on request", () => {
    expect(a11yString("ar", "progress", { current: 2, total: 10 })).toContain("2"); expect(a11yString("ar", "progress", { current: 2, total: 10 })).toContain("10");
    const ind = a11yString("ar", "progress", { current: 2, total: 10 }, { numerals: "arab" }); expect(ind).toContain("\u0662"); expect(ind).toContain("\u0661\u0660"); expect(/[0-9]/.test(ind)).toBe(false);
  });
  it("numerals option never touches non-Arabic locales", () => { expect(a11yString("fr", "progress", { current: 2, total: 3 }, { numerals: "arab" })).toContain("2"); });
  it("parameter values cannot inject placeholders", () => { expect(a11yString("en", "progress", { current: "{total}", total: 3 })).toBe("Step {total} of 3"); });
});

describe("joinLabelParts and isRtlLocale", () => {
  it("joins with the locale separator and skips empty parts", () => {
    expect(joinLabelParts(["Heart rate", "", "72 bpm", undefined, "  "], "en")).toBe("Heart rate, 72 bpm");
    expect(joinLabelParts(["معدل النبض", "٧٢"], "ar")).toBe("معدل النبض، ٧٢");
    expect(joinLabelParts([], "fr")).toBe("");
  });
  it("only Arabic is RTL", () => { expect(["ar", "en", "fr", "es"].map((l) => isRtlLocale(l))).toEqual([true, false, false, false]); });
});
