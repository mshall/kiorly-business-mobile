import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { WALLET_FLAG_KEY, WALLET_VERSION, isWalletEnabled } from "../../../packages/wallet/src";

const root = join(__dirname, "../../../packages/wallet");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has sources", () => { expect(sources.length).toBeGreaterThanOrEqual(6); });
  it("imports only relative files (zero runtime dependencies)", () => {
    for (const f of sources) for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
  });
  it("reads no environment, storage, clipboard, network, console, native module or Date directly", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|require\(|react-native|expo-/.test(readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")) }).toEqual({ f, hit: false });
  });
  it("package.json: no dependencies, name, version, single entry", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/wallet"); expect(pkg.version).toBe(WALLET_VERSION);
    expect(Object.keys(pkg.exports)).toEqual([".", "./package.json"]);
  });
  it("kill switch: default ON, only an explicit false disables", () => {
    expect(WALLET_FLAG_KEY).toBe("kuxf.wallet");
    expect(isWalletEnabled(undefined)).toBe(true); expect(isWalletEnabled(null)).toBe(true); expect(isWalletEnabled(true)).toBe(true); expect(isWalletEnabled(false)).toBe(false);
  });
});
