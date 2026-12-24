import * as fs from "fs";
import * as path from "path";
import {
  OFFLINE_FLAG_KEY, OFFLINE_LOCALES, OFFLINE_MESSAGES, OFFLINE_MESSAGE_KEYS, OFFLINE_VERSION, OfflineError, isRtlLocale, offlineMessage,
} from "../../../packages/offline/src";
import type { OfflineErrorCode } from "../../../packages/offline/src";

const pkgDir = path.join(__dirname, "../../../packages/offline");
const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
const walk = (d: string): string[] => fs.readdirSync(d).flatMap((f) => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });

describe("messages (ar, en, fr, es)", () => {
  test("every key exists in every locale, non-empty, and the key sets are identical", () => {
    expect([...OFFLINE_LOCALES]).toEqual(["ar", "en", "fr", "es"]);
    for (const l of OFFLINE_LOCALES) {
      expect(Object.keys(OFFLINE_MESSAGES[l]).sort()).toEqual([...OFFLINE_MESSAGE_KEYS].sort());
      for (const k of OFFLINE_MESSAGE_KEYS) expect(OFFLINE_MESSAGES[l][k].trim().length).toBeGreaterThan(10);
    }
  });
  test("Arabic is Arabic, the others are not, nothing has a placeholder or a stack-trace word, and refusals never echo record content", () => {
    for (const k of OFFLINE_MESSAGE_KEYS) {
      expect(OFFLINE_MESSAGES.ar[k]).toMatch(/[\u0600-\u06FF]/);
      for (const l of ["en", "fr", "es"] as const) expect(OFFLINE_MESSAGES[l][k]).not.toMatch(/[\u0600-\u06FF]/);
      for (const l of OFFLINE_LOCALES) expect(OFFLINE_MESSAGES[l][k]).not.toMatch(/[{}<>]|undefined|null|Error|OFFLINE_/);
    }
    expect(isRtlLocale("ar")).toBe(true); expect(isRtlLocale("en")).toBe(false);
  });
  test("a typed error maps to its key's text; unknown locale falls back to English, never to an empty string", () => {
    const e = new OfflineError("OFFLINE_CLASS_E_REFUSED", "payment");
    expect(offlineMessage(e, "fr")).toBe(OFFLINE_MESSAGES.fr["offline.refused.online_only"]);
    expect(offlineMessage(e, "xx")).toBe(OFFLINE_MESSAGES.en["offline.refused.online_only"]);
    expect(offlineMessage(new Error("raw"), "es").length).toBeGreaterThan(10);
    expect(offlineMessage(undefined).length).toBeGreaterThan(10);
  });
  test("every error code resolves to a key that has text in all four languages", () => {
    const codes: OfflineErrorCode[] = ["OFFLINE_CLASS_E_REFUSED", "OFFLINE_CLASS_REQUIRED", "OFFLINE_CLASS_UNKNOWN", "OFFLINE_CLASS_MISMATCH", "OFFLINE_CLASS_NOT_QUEUEABLE", "OFFLINE_PRECONDITION_REQUIRED", "OFFLINE_REVIEW_REQUIRED", "OFFLINE_NOT_A_WRITE", "OFFLINE_OWNER_REQUIRED", "OFFLINE_VAULT_UNENCRYPTED", "OFFLINE_STORE_UNAVAILABLE", "OFFLINE_DISABLED", "OFFLINE_DRAFT_NOT_FOUND", "OFFLINE_DRAFT_LOCKED"];
    for (const c of codes) { const e = new OfflineError(c); expect(e.message).toBe(c); for (const l of OFFLINE_LOCALES) expect(OFFLINE_MESSAGES[l][e.messageKey]).toBeTruthy(); }
  });
});

describe("package fitness", () => {
  test("zero runtime and peer dependencies, own semver, kill switch key", () => {
    expect(pkg.name).toBe("@kiorly/offline"); expect(pkg.version).toBe(OFFLINE_VERSION); expect(OFFLINE_VERSION).toBe("0.1.0");
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(OFFLINE_FLAG_KEY).toBe("kuxf.offline");
  });
  test("source imports only its own files: no platform module, no key, no network", () => {
    const files = walk(path.join(pkgDir, "src")).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect(m[1].startsWith(".")).toBe(true);
      expect(text).not.toMatch(/\brequire\(|\bfetch\(|XMLHttpRequest|expo-|react-native|SecureStore|AsyncStorage|localStorage|sessionStorage|indexedDB|\bsubtle\b|aes|AES-/i);
    }
  });
  test("the package holds no key material or secret-looking literal", () => {
    for (const f of walk(path.join(pkgDir, "src")).filter((x) => x.endsWith(".ts"))) {
      const text = fs.readFileSync(f, "utf8");
      expect(text).not.toMatch(/-----BEGIN|api[_-]?key|secret\s*[:=]|password\s*[:=]|bearer\s/i);
    }
  });
  test("README and CHANGELOG exist and name the version and the five classes", () => {
    const readme = fs.readFileSync(path.join(pkgDir, "README.md"), "utf8");
    const change = fs.readFileSync(path.join(pkgDir, "CHANGELOG.md"), "utf8");
    expect(change).toContain("0.1.0");
    for (const c of ["Class A", "Class B", "Class C", "Class D", "Class E"]) expect(readme).toContain(c);
    expect(readme).toContain("POLICY-01"); expect(readme).toContain("POLICY-02");
  });
});
