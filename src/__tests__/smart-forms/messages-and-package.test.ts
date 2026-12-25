import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  SMART_FORMS_LOCALES, SMART_FORMS_MESSAGE_KEYS, SMART_FORMS_MESSAGES, SMART_FORMS_STRING_REVIEW_STATUS,
  smartFormsMessage, smartFormsErrorMessage, SmartFormsError, isSmartFormsError, SMART_FORMS_FLAG_KEY, SMART_FORMS_VERSION, isSmartFormsEnabled,
} from "../../../packages/smart-forms/src";
import type { SmartFormsMessageKey } from "../../../packages/smart-forms/src";

const root = join(__dirname, "../../../packages/smart-forms");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene and ports", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has modular sources", () => { expect(sources.length).toBeGreaterThanOrEqual(10); });
  it("imports only relative files (zero runtime dependencies)", () => {
    for (const f of sources) for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
  });
  it("reads no environment, storage, network, console, clock, randomness, timer, native module or DOM directly", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|console\.|Date\.now|new Date|Math\.random|require\(|react-native|expo-|document\.|setTimeout|clearTimeout|structuredClone/.test(readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")) }).toEqual({ f, hit: false });
  });
  it("package.json: zero dependencies, name, version, expected entries and scripts", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/smart-forms"); expect(pkg.version).toBe(SMART_FORMS_VERSION);
    expect(Object.keys(pkg.exports)).toEqual([".", "./testing", "./package.json"]);
    expect(pkg.scripts.build).toBe("node scripts/build.mjs");
    expect(pkg.scripts["pack:vendor"]).toBe("node scripts/pack-vendor.mjs");
    expect(existsSync(join(root, "README.md")) && existsSync(join(root, "CHANGELOG.md"))).toBe(true);
  });
  it("kill switch flag key and default-ON semantics match contracts flag", () => {
    expect(SMART_FORMS_FLAG_KEY).toBe("kuxf.smart_forms");
    expect(isSmartFormsEnabled(false)).toBe(false);
    expect(isSmartFormsEnabled(true)).toBe(true);
    expect(isSmartFormsEnabled(undefined)).toBe(true);
  });
});

describe("four-language strings and error mapping", () => {
  it("ships ar, en, fr, es with every key non-empty, Latin digits only, review status labelled", () => {
    expect([...SMART_FORMS_LOCALES].sort()).toEqual(["ar", "en", "es", "fr"]);
    for (const l of SMART_FORMS_LOCALES) {
      for (const k of SMART_FORMS_MESSAGE_KEYS) {
        const s = smartFormsMessage(l, k);
        expect(typeof s).toBe("string");
        expect(s.length).toBeGreaterThan(3);
        expect(s).not.toMatch(/[٠-٩۰-۹]/);
      }
    }
    expect(SMART_FORMS_STRING_REVIEW_STATUS.ar).toBe("DRAFT");
    expect(SMART_FORMS_STRING_REVIEW_STATUS.en).toBe("DRAFT");
    expect(SMART_FORMS_STRING_REVIEW_STATUS.fr).toBe("MACHINE_DRAFT");
    expect(SMART_FORMS_STRING_REVIEW_STATUS.es).toBe("MACHINE_DRAFT");
    expect(SMART_FORMS_MESSAGE_KEYS.length).toBe(Object.keys(SMART_FORMS_MESSAGES.en).length);
  });

  it("falls back to English explicitly for unknown locale and maps errors via messageKey only (no values in message)", () => {
    for (const k of SMART_FORMS_MESSAGE_KEYS) expect(smartFormsMessage("de" as never, k)).toBe(SMART_FORMS_MESSAGES.en[k]);
    const e = new SmartFormsError("SMART_FORMS_CLASS_E_REFUSED", "payment");
    expect(e.message).toBe("SMART_FORMS_CLASS_E_REFUSED");
    expect(smartFormsErrorMessage(e, "ar")).toBe(SMART_FORMS_MESSAGES.ar[e.messageKey as SmartFormsMessageKey]);
    expect(smartFormsErrorMessage(new Error("contains sensitive note text"), "en")).toBe(SMART_FORMS_MESSAGES.en["smartforms.store_failed"]);
  });

  it("isSmartFormsError recognizes cross-realm-style plain errors with name and code", () => {
    expect(isSmartFormsError(new SmartFormsError("SMART_FORMS_CONFLICT"))).toBe(true);
    expect(isSmartFormsError({ name: "SmartFormsError", code: "SMART_FORMS_CONFLICT" })).toBe(true);
    expect(isSmartFormsError({ code: "SMART_FORMS_CONFLICT" })).toBe(false);
    expect(isSmartFormsError(null)).toBe(false);
  });
});
