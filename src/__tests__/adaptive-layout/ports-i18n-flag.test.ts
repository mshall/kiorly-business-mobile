import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createStaticWindowPort, fallbackWindowPort, LAYOUT_LOCALES, LAYOUT_STRING_KEYS, LAYOUT_STRINGS, LAYOUT_STRING_REVIEW_STATUS, layoutString, ADAPTIVE_LAYOUT_FLAG_KEY, isAdaptiveLayoutEnabled, ADAPTIVE_LAYOUT_VERSION } from "../../../packages/adaptive-layout/src";

describe("window port", () => {
  it("static port returns normalised metrics and has no subscription", () => { const p = createStaticWindowPort({ width: 1024, height: 768 }); expect(p.get()).toEqual({ width: 1024, height: 768, fontScale: 1 }); expect(p.subscribe).toBeUndefined(); });
  it("fallback port is a compact phone", () => { expect(fallbackWindowPort.get()).toEqual({ width: 360, height: 640, fontScale: 1 }); });
});

describe("strings", () => {
  it("four languages, same keys, no empty value", () => {
    expect([...LAYOUT_LOCALES]).toEqual(["ar", "en", "fr", "es"]);
    for (const l of LAYOUT_LOCALES) { expect(Object.keys(LAYOUT_STRINGS[l]).sort()).toEqual([...LAYOUT_STRING_KEYS].sort()); for (const k of LAYOUT_STRING_KEYS) expect(LAYOUT_STRINGS[l][k].trim().length).toBeGreaterThan(0); }
  });
  it("Arabic is Arabic script, others are not", () => { for (const k of LAYOUT_STRING_KEYS) { expect(/[\u0600-\u06FF]/.test(LAYOUT_STRINGS.ar[k])).toBe(true); for (const l of ["en", "fr", "es"] as const) expect(/[\u0600-\u06FF]/.test(LAYOUT_STRINGS[l][k])).toBe(false); } });
  it("review status", () => { expect(LAYOUT_STRING_REVIEW_STATUS).toEqual({ ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" }); });
  it("lookup falls back to English and returns the key when unknown", () => { expect(layoutString("de" as never, "navigation")).toBe(LAYOUT_STRINGS.en.navigation); expect(layoutString("en", "zzz" as never)).toBe("zzz"); });
});

describe("kill switch", () => {
  it("key and semantics", () => { expect(ADAPTIVE_LAYOUT_FLAG_KEY).toBe("kuxf.adaptive_layout"); expect(isAdaptiveLayoutEnabled(false)).toBe(false); for (const v of [true, null, undefined]) expect(isAdaptiveLayoutEnabled(v)).toBe(true); });
  it("version matches package.json", () => { expect(ADAPTIVE_LAYOUT_VERSION).toBe(JSON.parse(readFileSync(join(__dirname, "../../../packages/adaptive-layout/package.json"), "utf8")).version); });
});

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : f.endsWith(".ts") ? [f] : []; });
const files = walk(join(__dirname, "../../../packages/adaptive-layout/src"));
describe("source purity", () => {
  it("has files to scan", () => { expect(files.length).toBeGreaterThan(6); });
  it("no console, clock, randomness, network, storage, timers, process or React Native imports", () => {
    const banned = /\b(console\.|Date\.now|new Date\(|Math\.random|fetch\(|XMLHttpRequest|localStorage|sessionStorage|AsyncStorage|setTimeout|setInterval|process\.env|require\(|from\s+["'](react|react-native|expo)[^"']*["'])/;
    for (const f of files) { const code = readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n"); expect({ f, hit: banned.exec(code)?.[0] }).toEqual({ f, hit: undefined }); }
  });
  it("no legacy brand word anywhere in the package", () => {
    const w = ["kio", "rex"].join("");
    for (const f of [...files, join(__dirname, "../../../packages/adaptive-layout/package.json")]) expect({ f, bad: readFileSync(f, "utf8").toLowerCase().includes(w) }).toEqual({ f, bad: false });
  });
});
