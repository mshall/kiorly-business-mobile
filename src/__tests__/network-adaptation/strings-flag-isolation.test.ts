import * as fs from "fs";
import * as path from "path";
import {
  NETWORK_STRINGS, NETWORK_LOCALES, NETWORK_STRING_KEYS, formatNetworkString, noticeKeyFor, NETWORK_ADAPTATION_FLAG, isNetworkAdaptationEnabled, SDK_VERSION,
  createManualPort, createNetworkAdaptation,
} from "../../../packages/network-adaptation/src";

const PKG = path.join(__dirname, "../../../packages/network-adaptation");

describe("strings", () => {
  it("every key exists in ar, en, fr and es, is non-empty, and keeps the same placeholders", () => {
    expect([...NETWORK_LOCALES].sort()).toEqual(["ar", "en", "es", "fr"]);
    for (const k of NETWORK_STRING_KEYS) {
      const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join();
      for (const l of NETWORK_LOCALES) { expect(NETWORK_STRINGS[l][k].trim().length).toBeGreaterThan(0); expect(ph(NETWORK_STRINGS[l][k])).toBe(ph(NETWORK_STRINGS.en[k])); }
      expect(Object.keys(NETWORK_STRINGS.en).sort()).toEqual([...NETWORK_STRING_KEYS].sort());
    }
  });
  it("no locale silently reuses the English text", () => {
    for (const k of NETWORK_STRING_KEYS) for (const l of ["ar", "fr", "es"] as const) expect(NETWORK_STRINGS[l][k]).not.toBe(NETWORK_STRINGS.en[k]);
  });
  it("Arabic strings are Arabic script", () => { for (const k of NETWORK_STRING_KEYS) expect(NETWORK_STRINGS.ar[k]).toMatch(/[\u0600-\u06FF]/); });
  it("formats placeholders and leaves unknown ones visible", () => {
    expect(formatNetworkString("en", "network.willRetry", { seconds: 5 })).toBe("Trying again in 5 seconds.");
    expect(formatNetworkString("fr", "network.willRetry")).toContain("{{seconds}}");
  });
  it("notice: offline over slow over data saver; unknown and disabled show nothing", () => {
    const snap = (c: string, saver = false) => createNetworkAdaptation({ port: createManualPort({ connected: c !== "OFFLINE", effectiveType: c === "SLOW" ? "2g" : undefined, saveData: saver }) }).snapshot();
    expect(noticeKeyFor(snap("OFFLINE", true))).toBe("network.offline");
    expect(noticeKeyFor(snap("SLOW", true))).toBe("network.slow");
    expect(noticeKeyFor(snap("UNKNOWN", true))).toBe("network.dataSaver");
    expect(noticeKeyFor(snap("UNKNOWN"))).toBeNull();
    expect(noticeKeyFor(createNetworkAdaptation({ port: createManualPort(), isEnabled: () => false }).snapshot())).toBeNull();
  });
});

describe("kill switch", () => {
  it("flag key matches the contracts catalogue entry", () => { expect(NETWORK_ADAPTATION_FLAG).toBe("kuxf.network_adaptation"); });
  it("default ON: only an explicit false disables", () => {
    expect(isNetworkAdaptationEnabled(() => undefined)).toBe(true);
    expect(isNetworkAdaptationEnabled(() => null)).toBe(true);
    expect(isNetworkAdaptationEnabled(() => true)).toBe(true);
    expect(isNetworkAdaptationEnabled(() => false)).toBe(false);
    expect(isNetworkAdaptationEnabled(() => { throw new Error("down"); })).toBe(true);
    expect(isNetworkAdaptationEnabled((k) => (k === NETWORK_ADAPTATION_FLAG ? false : true))).toBe(false);
  });
});

describe("package hygiene", () => {
  const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
  const sources = files(path.join(PKG, "src")).filter((f) => f.endsWith(".ts"));

  it("source imports nothing but its own files (zero runtime dependencies, no react-native, no netinfo, no Node built-ins)", () => {
    expect(sources.length).toBeGreaterThan(5);
    for (const f of sources) for (const m of fs.readFileSync(f, "utf8").matchAll(/(?:from|import|require\()\s*["']([^"']+)["']/g)) expect({ f: path.basename(f), spec: m[1] }).toEqual({ f: path.basename(f), spec: expect.stringMatching(/^\.\//) });
  });
  it("source has no timers, network calls, storage or logging", () => {
    for (const f of sources) {
      const code = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect({ f: path.basename(f), hit: /\b(setTimeout|setInterval|fetch\(|XMLHttpRequest|localStorage|AsyncStorage|console\.|process\.)/.test(code) }).toEqual({ f: path.basename(f), hit: false });
    }
  });
  it("package.json: version, zero dependencies, sideEffects false, an export per entry", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG, "package.json"), "utf8"));
    expect(pkg.version).toBe(SDK_VERSION); expect(pkg.name).toBe("@kiorly/network-adaptation");
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined(); expect(pkg.sideEffects).toBe(false);
    for (const e of ["classify", "backoff", "budgets", "ports", "controller", "strings", "flag"]) expect(pkg.exports[`./${e}`]).toBeDefined();
  });
  it("this lane does not modify the packages it serves (adoption is by REQUEST to their owners)", () => {
    const repo = path.join(PKG, "../..");
    const imports = (d: string) => files(d).filter((f) => /\.(ts|tsx)$/.test(f)).some((f) => fs.readFileSync(f, "utf8").includes("network-adaptation"));
    expect(imports(path.join(repo, "packages/document-capture/src"))).toBe(false);
  });
});
