import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  NOTIFICATION_LOCALES, NOTIFICATION_MESSAGE_KEYS, NOTIFICATION_MESSAGES, NOTIFICATION_STRING_REVIEW_STATUS,
  notificationMessage, notificationActionLabel,
  NOTIFICATION_ACTIONS_FLAG_KEY, NOTIFICATION_ACTIONS_VERSION, isNotificationActionsEnabled,
} from "../../../packages/notification-actions/src";

const root = join(__dirname, "../../../packages/notification-actions");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has modular sources (>= 8)", () => { expect(sources.length).toBeGreaterThanOrEqual(8); });
  it("imports only relative files (zero runtime dependencies, no cross-package import in package src)", () => {
    for (const f of sources) for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
  });
  it("reads no environment, storage, network, console, clock, randomness, timer, native module or DOM directly", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|structuredClone/.test(readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")) }).toEqual({ f, hit: false });
  });
  it("package.json: zero dependencies, exact name/version, expected exports and scripts", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/notification-actions"); expect(pkg.version).toBe(NOTIFICATION_ACTIONS_VERSION);
    expect(Object.keys(pkg.exports)).toEqual([".", "./testing", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });
  it("kill switch key and version constants match package metadata", () => {
    expect(NOTIFICATION_ACTIONS_FLAG_KEY).toBe("kuxf.notification_actions");
    expect(isNotificationActionsEnabled(null)).toBe(true);
    expect(isNotificationActionsEnabled(false)).toBe(false);
  });
});

describe("messages and static action labels", () => {
  it("22+ message keys complete across ar, en, fr, es, Latin digits only, review statuses labelled", () => {
    expect([...NOTIFICATION_LOCALES].sort()).toEqual(["ar", "en", "es", "fr"]);
    expect(NOTIFICATION_MESSAGE_KEYS.length).toBe(Object.keys(NOTIFICATION_MESSAGES.en).length);
    for (const l of NOTIFICATION_LOCALES) for (const k of NOTIFICATION_MESSAGE_KEYS) {
      const s = notificationMessage(l, k);
      expect(s.length).toBeGreaterThan(1);
      expect(s).not.toMatch(/[٠-٩۰-۹]/);
    }
    expect(NOTIFICATION_STRING_REVIEW_STATUS.fr).toBe("MACHINE_DRAFT");
    expect(NOTIFICATION_STRING_REVIEW_STATUS.es).toBe("MACHINE_DRAFT");
    expect(NOTIFICATION_STRING_REVIEW_STATUS.en).toBe("DRAFT");
  });

  it("unknown locale falls back explicitly to English; action label helper returns undefined for unknown action (never input)", () => {
    for (const k of NOTIFICATION_MESSAGE_KEYS) expect(notificationMessage("xx" as never, k)).toBe(NOTIFICATION_MESSAGES.en[k]);
    expect(notificationActionLabel("en", "open")).toBe(NOTIFICATION_MESSAGES.en["label.action.open"]);
    expect(notificationActionLabel("en", "acknowledge")).toBe(NOTIFICATION_MESSAGES.en["label.action.acknowledge"]);
    expect(notificationActionLabel("en", "unknown_action")).toBeUndefined();
    expect(notificationActionLabel("en", "patient_123")).toBeUndefined();
  });
});
