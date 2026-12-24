import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { CONSENT_LOCALES, ConsentTextCatalogue, SIGNATURE_STRING_KEYS, SIGNATURE_STRINGS, SignatureError, layoutHints, t, contentHash } from "../../../packages/signature/src";

const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SignatureError).code; } return null; };
const PKG = join(__dirname, "../../../packages/signature");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

describe("strings in ar, en, fr, es", () => {
  it("has the same keys in every locale, none empty, none identical to English except where it is a proper cognate", () => {
    for (const l of CONSENT_LOCALES) {
      expect(Object.keys(SIGNATURE_STRINGS[l]).sort()).toEqual([...SIGNATURE_STRING_KEYS].sort());
      for (const k of SIGNATURE_STRING_KEYS) expect(t(l, k).trim().length).toBeGreaterThan(0);
    }
    const untranslated = SIGNATURE_STRING_KEYS.filter((k) => t("fr", k) === t("en", k) || t("es", k) === t("en", k) || t("ar", k) === t("en", k));
    expect(untranslated).toEqual([]);
  });
  it("Arabic strings are Arabic script", () => { for (const k of SIGNATURE_STRING_KEYS) expect(t("ar", k)).toMatch(/[\u0600-\u06FF]/); });
  it("no string claims legal effect, in any language", () => {
    const banned = [/legally[- ]binding/i, /legal(ly)? (valid|effective|equivalent)/i, /qualified (electronic )?signature/i, /ملزم/, /قانونية? (كاملة|ملزمة)/, /juridiquement (valable|contraignant)/i, /légalement (valable|contraignant)/i, /valeur juridique/i, /jurídicamente (válid|vinculante)/i, /legalmente (válid|vinculante)/i, /validez legal/i];
    for (const l of CONSENT_LOCALES) for (const k of SIGNATURE_STRING_KEYS) for (const b of banned) expect(t(l, k)).not.toMatch(b);
  });
  it("refuses an unsupported locale instead of falling back", () => {
    expect(code(() => t("de" as never, "consent.title"))).toBe("LOCALE_UNSUPPORTED");
    expect(code(() => layoutHints("de" as never))).toBe("LOCALE_UNSUPPORTED");
  });
  it("layout mirrors with the language but the drawing surface and stored strokes never do", () => {
    expect(layoutHints("ar")).toMatchObject({ direction: "rtl", mirrorSurface: false, mirrorStoredStrokes: false, codesAndNumeralsDirection: "ltr", textAlign: "start" });
    for (const l of ["en", "fr", "es"] as const) expect(layoutHints(l)).toMatchObject({ direction: "ltr", mirrorSurface: false, mirrorStoredStrokes: false });
  });
});

describe("consent text catalogue", () => {
  const cat = new ConsentTextCatalogue();
  cat.register({ documentId: "record-sharing", version: "3", locale: "en", text: "English wording", status: "APPROVED" });
  cat.register({ documentId: "record-sharing", version: "3", locale: "ar", text: "نص عربي" });
  it("computes the content hash at registration", () => { expect(cat.resolve("record-sharing", "3", "en", { allowDraft: false }).contentHash).toBe(contentHash("English wording")); });
  it("never falls back to another language", () => { expect(code(() => cat.resolve("record-sharing", "3", "fr", { allowDraft: true }))).toBe("CONSENT_TEXT_MISSING"); expect(cat.localesFor("record-sharing", "3")).toEqual(["ar", "en"]); });
  it("draft wording is usable only where drafts are allowed", () => {
    expect(code(() => cat.resolve("record-sharing", "3", "ar", { allowDraft: false }))).toBe("CONSENT_TEXT_NOT_APPROVED");
    expect(cat.resolve("record-sharing", "3", "ar", { allowDraft: true }).status).toBe("DRAFT_NEEDS_HUMAN");
  });
  it("a registered version is immutable: new wording needs a new version", () => {
    expect(code(() => cat.register({ documentId: "record-sharing", version: "3", locale: "en", text: "Changed wording" }))).toBe("DUPLICATE_ENTRY");
    expect(() => cat.register({ documentId: "record-sharing", version: "3", locale: "en", text: "English wording\r\n", status: "APPROVED" })).not.toThrow(); // same canonical text
    expect(() => cat.register({ documentId: "record-sharing", version: "4", locale: "en", text: "Changed wording" })).not.toThrow();
  });
});

describe("package hygiene", () => {
  const files = walk(join(PKG, "src")).filter((f) => f.endsWith(".ts"));
  it("has zero runtime dependencies", () => {
    const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.peerDependencies ?? {}).toEqual({});
  });
  it("imports only relative files: no native, UI, network or Marketplace code", () => {
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/from\s+["']([^"']+)["']/g)) expect(m[1].startsWith(".")).toBe(true);
  });
  it("never logs, never reads a clock or randomness, never touches storage or the network", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(src).not.toMatch(/console\.|Date\.now|new Date\(\)|Math\.random|fetch\(|XMLHttpRequest|localStorage|AsyncStorage|require\(/);
    }
  });
  it("source and strings never state legal effect", () => {
    for (const f of files) expect(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).not.toMatch(/legally[- ]binding|legal(ly)? valid/i);
  });
});
