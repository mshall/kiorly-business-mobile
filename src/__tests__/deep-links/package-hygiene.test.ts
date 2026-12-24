import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "../../../packages/deep-links");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has sources", () => { expect(sources.length).toBeGreaterThan(5); });
  it("imports only relative files (zero runtime dependencies, no react, no react-native, no expo)", () => {
    for (const f of sources) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
    }
  });
  it("reads no environment, storage, clipboard, network or global URL state", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|new URL\(|console\./.test(readFileSync(f, "utf8")) }).toEqual({ f, hit: false });
  });
  it("package.json: no dependencies of any kind, version and exports as documented", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/deep-links");
    expect(Object.keys(pkg.exports)).toEqual([".", "./presets", "./package.json"]);
  });
  it("SDK_VERSION matches package.json", () => {
    const { SDK_VERSION } = require("../../../packages/deep-links/src");
    expect(SDK_VERSION).toBe(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version);
  });
});
