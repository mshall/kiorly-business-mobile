import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  QUEUE_LOCALES, QUEUE_MESSAGE_KEYS, QUEUE_MESSAGES, QUEUE_STRING_REVIEW_STATUS, queueMessage,
  QUEUE_FLAG_KEY, QUEUE_VERSION, isQueueEnabled,
} from "../../../packages/queue/src";

const root = join(__dirname, "../../../packages/queue");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has modular sources (>= 8)", () => { expect(sources.length).toBeGreaterThanOrEqual(8); });
  it("imports only relative files (zero runtime dependencies)", () => {
    for (const f of sources) for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
  });
  it("no timers, clock, random, storage, network, console or DOM accessed directly in src", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|setInterval|structuredClone/.test(readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")) }).toEqual({ f, hit: false });
  });
  it("package.json: zero dependencies, name/version, exports and scripts", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/queue"); expect(pkg.version).toBe(QUEUE_VERSION);
    expect(Object.keys(pkg.exports)).toEqual([".", "./testing", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });
  it("kill switch key kuxf.queue and flag helper default ON unless strict false", () => {
    expect(QUEUE_FLAG_KEY).toBe("kuxf.queue");
    expect(isQueueEnabled(undefined)).toBe(true);
    expect(isQueueEnabled(false)).toBe(false);
  });
});

describe("strings completeness and fallbacks", () => {
  it("all keys present across ar, en, fr, es; fr/es MACHINE_DRAFT; unknown locale falls back to English", () => {
    expect([...QUEUE_LOCALES].sort()).toEqual(["ar", "en", "es", "fr"]);
    expect(QUEUE_MESSAGE_KEYS.length).toBe(Object.keys(QUEUE_MESSAGES.en).length);
    for (const l of QUEUE_LOCALES) for (const k of QUEUE_MESSAGE_KEYS) {
      expect(queueMessage(l, k).length).toBeGreaterThan(1);
    }
    expect(QUEUE_STRING_REVIEW_STATUS.fr).toBe("MACHINE_DRAFT");
    expect(QUEUE_STRING_REVIEW_STATUS.es).toBe("MACHINE_DRAFT");
    for (const k of QUEUE_MESSAGE_KEYS) expect(queueMessage("zz" as never, k)).toBe(QUEUE_MESSAGES.en[k]);
  });
});
