import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ACCESSIBILITY_FLAG_KEY, isAccessibilityEnabled, ACCESSIBILITY_VERSION } from "../../../packages/accessibility/src";

describe("kill switch", () => {
  it("key and semantics: only an explicit false disables", () => {
    expect(ACCESSIBILITY_FLAG_KEY).toBe("kuxf.accessibility");
    expect(isAccessibilityEnabled(false)).toBe(false);
    for (const v of [true, null, undefined]) expect(isAccessibilityEnabled(v)).toBe(true);
  });
  it("version", () => { expect(ACCESSIBILITY_VERSION).toBe(JSON.parse(readFileSync(join(__dirname, "../../../packages/accessibility/package.json"), "utf8")).version); });
});

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : f.endsWith(".ts") ? [f] : []; });
const files = walk(join(__dirname, "../../../packages/accessibility/src"));

describe("source purity", () => {
  it("has files to scan", () => { expect(files.length).toBeGreaterThan(8); });
  it("no console, clock, randomness, network, storage, timers, process or React Native imports", () => {
    const banned = /\b(console\.|Date\.now|new Date\(|Math\.random|fetch\(|XMLHttpRequest|localStorage|sessionStorage|AsyncStorage|setTimeout|setInterval|process\.env|require\(|from\s+["'](react|react-native|expo)[^"']*["'])/;
    for (const f of files) { const code = readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n"); expect({ f, hit: banned.exec(code)?.[0] }).toEqual({ f, hit: undefined }); }
  });
  it("no legacy brand word anywhere in the package", () => {
    const w = ["kio", "rex"].join("");
    for (const f of [...files, join(__dirname, "../../../packages/accessibility/package.json")]) expect({ f, bad: readFileSync(f, "utf8").toLowerCase().includes(w) }).toEqual({ f, bad: false });
  });
});
