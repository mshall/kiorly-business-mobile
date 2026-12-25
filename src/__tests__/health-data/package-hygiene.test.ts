import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { HEALTH_VERSION } from "../../../packages/health-data/src";

const root = join(__dirname, "../../../packages/health-data");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("@kiorly/health-data package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("modular sources (>=8 .ts files) and relative-only imports (zero runtime deps)", () => {
    expect(sources.length).toBeGreaterThanOrEqual(8);
    for (const f of sources) {
      for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect(m[1]!.startsWith(".")).toBe(true);
    }
  });
  it("no clock, random, timer, storage, network, console, RN/Expo or DOM access directly in src", () => {
    const rx = /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|setInterval|structuredClone/;
    for (const f of sources) {
      const clean = readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect({ f, hit: rx.test(clean) }).toEqual({ f, hit: false });
    }
  });
  it("package.json metadata and exports exact", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.name).toBe("@kiorly/health-data");
    expect(pkg.version).toBe(HEALTH_VERSION);
    expect(pkg.private).toBe(true);
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect(Object.keys(pkg.exports)).toEqual([".", "./testing", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });
});
