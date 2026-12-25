import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { NATIVE_ADAPTERS_VERSION } from "../../../packages/native-adapters/src";

const root = join(__dirname, "../../../packages/native-adapters");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("native-adapters package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  it("modular sources and relative-only imports (zero runtime dependencies)", () => {
    expect(sources.length).toBeGreaterThanOrEqual(5);
    for (const f of sources) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect(m[1]!.startsWith(".")).toBe(true);
    }
  });
  it("no network, storage, clock, random, timer, console, RN/Expo or DOM globals in src", () => {
    const rx = /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|setInterval/;
    for (const f of sources) {
      const clean = readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect({ f, hit: rx.test(clean) }).toEqual({ f, hit: false });
    }
  });
  it("no unverified support claim phrases in sources or README", () => {
    const rx = /supported on (iOS|Android|Huawei)/i;
    for (const f of [...sources, join(root, "README.md")]) expect(rx.test(readFileSync(f, "utf8"))).toBe(false);
  });
  it("package.json zero deps, private, exact exports entries and matching version constant", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.name).toBe("@kiorly/native-adapters");
    expect(pkg.version).toBe(NATIVE_ADAPTERS_VERSION);
    expect(pkg.private).toBe(true);
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect(Object.keys(pkg.exports)).toEqual([".", "./wallet-ios", "./wallet-android", "./nfc-ios", "./nfc-android", "./wallet-huawei", "./nfc-huawei", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });
});
