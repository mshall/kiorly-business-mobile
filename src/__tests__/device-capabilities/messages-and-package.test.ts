import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  DEVICE_CAPABILITIES_LOCALES, DEVICE_CAPABILITIES_MESSAGE_KEYS, DEVICE_CAPABILITIES_MESSAGES,
  DEVICE_CAPABILITIES_STRING_REVIEW_STATUS, deviceCapMessage, DEVICE_CAPABILITIES_FLAG_KEY, DEVICE_CAPABILITIES_VERSION,
  isDeviceCapabilitiesEnabled,
} from "../../../packages/device-capabilities/src";
import { createClipboardReaderSpy, createPermissionPortFake, createProbeFake } from "../../../packages/device-capabilities/src/testing";

const root = join(__dirname, "../../../packages/device-capabilities");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has modular sources (>= 9 files)", () => { expect(sources.length).toBeGreaterThanOrEqual(9); });
  it("imports only relative files (zero runtime dependencies)", () => {
    for (const f of sources) for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
  });
  it("reads no environment, storage, network, console, clock, randomness, timer, native module or DOM directly", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|structuredClone/.test(readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")) }).toEqual({ f, hit: false });
  });
  it("package.json: zero dependencies, exact name/version, entries and scripts", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/device-capabilities"); expect(pkg.version).toBe(DEVICE_CAPABILITIES_VERSION);
    expect(Object.keys(pkg.exports)).toEqual([".", "./testing", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });
  it("kill switch flag key is kuxf.device_capabilities (schema-valid underscore), default ON only explicit false off", () => {
    expect(DEVICE_CAPABILITIES_FLAG_KEY).toBe("kuxf.device_capabilities");
    expect(isDeviceCapabilitiesEnabled(false)).toBe(false);
    expect(isDeviceCapabilitiesEnabled(undefined)).toBe(true);
  });
  it("testing entry fakes export clean spies with counters", () => {
    expect(createClipboardReaderSpy("x").calls).toBe(0);
    expect(createPermissionPortFake({}).queryCalls).toBe(0);
    expect(createProbeFake(true).calls).toBe(0);
  });
});

describe("four-language strings", () => {
  it("ar, en, fr, es complete with Latin digits only and review labels", () => {
    expect([...DEVICE_CAPABILITIES_LOCALES].sort()).toEqual(["ar", "en", "es", "fr"]);
    for (const l of DEVICE_CAPABILITIES_LOCALES) for (const k of DEVICE_CAPABILITIES_MESSAGE_KEYS) {
      const s = deviceCapMessage(l, k);
      expect(s.length).toBeGreaterThan(3);
      expect(s).not.toMatch(/[٠-٩۰-۹]/);
    }
    expect(DEVICE_CAPABILITIES_STRING_REVIEW_STATUS.fr).toBe("MACHINE_DRAFT");
    expect(DEVICE_CAPABILITIES_STRING_REVIEW_STATUS.es).toBe("MACHINE_DRAFT");
    expect(DEVICE_CAPABILITIES_STRING_REVIEW_STATUS.en).toBe("DRAFT");
    expect(DEVICE_CAPABILITIES_MESSAGE_KEYS.length).toBe(Object.keys(DEVICE_CAPABILITIES_MESSAGES.en).length);
  });
  it("unknown locale falls back explicitly to English", () => {
    for (const k of DEVICE_CAPABILITIES_MESSAGE_KEYS) expect(deviceCapMessage("zz" as never, k)).toBe(DEVICE_CAPABILITIES_MESSAGES.en[k]);
  });
});
