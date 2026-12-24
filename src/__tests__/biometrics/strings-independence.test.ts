import * as fs from "fs";
import * as path from "path";
import { A11Y_REQUIREMENTS, BIOMETRICS_LOCALES, BIOMETRICS_STRINGS, BIOMETRICS_STRING_KEYS, biometricsText, isRtl } from "../../../packages/biometrics/src";

const pkgDir = path.join(__dirname, "../../../packages/biometrics");
const walk = (d: string): string[] => fs.readdirSync(d).flatMap((f) => (fs.statSync(path.join(d, f)).isDirectory() ? walk(path.join(d, f)) : [path.join(d, f)]));
const sources = () => walk(path.join(pkgDir, "src")).filter((f) => f.endsWith(".ts"));
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1");

describe("strings: ar, en, fr, es", () => {
  it("every key exists, is non-empty and is translated in all four locales", () => {
    expect([...BIOMETRICS_LOCALES]).toEqual(["ar", "en", "fr", "es"]);
    for (const l of BIOMETRICS_LOCALES) {
      expect(Object.keys(BIOMETRICS_STRINGS[l]).sort()).toEqual([...BIOMETRICS_STRING_KEYS].sort());
      for (const k of BIOMETRICS_STRING_KEYS) expect(BIOMETRICS_STRINGS[l][k].trim().length).toBeGreaterThan(1);
    }
  });
  it("non-English locales differ from English for every key except proper nouns and symbols", () => {
    for (const l of ["ar", "fr", "es"] as const) for (const k of BIOMETRICS_STRING_KEYS) {
      if (BIOMETRICS_STRINGS[l][k] === BIOMETRICS_STRINGS.en[k]) throw new Error(`${l} ${k} is untranslated`);
    }
  });
  it("Arabic is Arabic script and the layout is RTL only for ar", () => {
    for (const k of BIOMETRICS_STRING_KEYS) expect(BIOMETRICS_STRINGS.ar[k]).toMatch(/[\u0600-\u06FF]/);
    expect(isRtl("ar")).toBe(true); expect(isRtl("en")).toBe(false); expect(isRtl("fr")).toBe(false); expect(isRtl("es")).toBe(false);
  });
  it("placeholders are the same in every locale and are filled by biometricsText", () => {
    const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");
    for (const k of BIOMETRICS_STRING_KEYS) for (const l of BIOMETRICS_LOCALES) expect(ph(BIOMETRICS_STRINGS[l][k])).toBe(ph(BIOMETRICS_STRINGS.en[k]));
    expect(biometricsText("en", "biometrics.settings.graceSeconds", { seconds: 15 })).toBe("15 seconds");
    expect(biometricsText("ar", "biometrics.settings.graceSeconds", { seconds: 15 })).toContain("15");
  });
  it("wording keeps the lock and the step-up apart and never promises more than it does", () => {
    for (const l of BIOMETRICS_LOCALES) {
      expect(BIOMETRICS_STRINGS[l]["biometrics.stepUp.deviceUnlockNotEnough"]).not.toBe(BIOMETRICS_STRINGS[l]["biometrics.lock.body"]);
      for (const k of BIOMETRICS_STRING_KEYS) expect(BIOMETRICS_STRINGS[l][k]).not.toMatch(/\{\{(?!seconds)/);
    }
  });
  it("accessibility contract is declared", () => { expect(A11Y_REQUIREMENTS).toContain("NO_SENSITIVE_TEXT_ON_LOCK_SCREEN"); });
});

describe("independence and privacy of the package", () => {
  it("zero runtime dependencies and no peer dependencies", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({}); expect(pkg.peerDependencies ?? {}).toEqual({}); expect(pkg.sideEffects).toBe(false);
    expect(pkg.name).toBe("@kiorly/biometrics");
  });
  it("every import is relative: no native module, no React, no Marketplace, no vendor SDK", () => {
    for (const f of sources()) {
      const src = stripComments(fs.readFileSync(f, "utf8"));
      for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f: path.basename(f), spec: m[1] }).toEqual({ f: path.basename(f), spec: expect.stringMatching(/^\.\.?\//) });
    }
  });
  it("no logging, no network, no storage API, no randomness in any source", () => {
    for (const f of sources()) {
      const src = stripComments(fs.readFileSync(f, "utf8"));
      expect({ f: path.basename(f), hit: /\bconsole\.|\bfetch\(|XMLHttpRequest|localStorage|sessionStorage|AsyncStorage|SecureStore|Math\.random|crypto\.getRandomValues|navigator\./.test(src) }).toEqual({ f: path.basename(f), hit: false });
    }
  });
  it("the public surface has no place for biometric data: no export or type is named like a template, image, vector or score", () => {
    const names = sources().flatMap((f) => [...stripComments(fs.readFileSync(f, "utf8")).matchAll(/export\s+(?:declare\s+)?(?:const|function|class|interface|type|enum)\s+(\w+)/g)].map((m) => m[1]!));
    expect(names.length).toBeGreaterThan(40);
    for (const n of names) expect(n).not.toMatch(/template|fingerprint|faceprint|embedding|feature(vector|set)|raw(bio|sensor)|minutiae|iris|score|image/i);
  });
  it("persistence is only the two lock preference keys, through the injected port", () => {
    const src = stripComments(fs.readFileSync(path.join(pkgDir, "src/lock/controller.ts"), "utf8"));
    const keys = [...src.matchAll(/prefs\.set\(([^,]+),/g)].map((m) => m[1]);
    for (const k of keys) expect(k).toMatch(/LOCK_PREF_KEYS\.(enabled|graceSeconds)/);
  });
});
