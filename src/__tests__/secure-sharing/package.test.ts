import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { SDK_VERSION, SECURE_SHARING_FLAG, SHARE_CONTRACT_VERSION, SHARE_LOCALES, SHARE_MESSAGES, SHARE_MESSAGE_KEYS, SHARE_POLICY, API_VERSION, createMessages, normalizeCode, formatCode, createSecret } from "../../../packages/secure-sharing/src";

const root = join(__dirname, "../../../packages/secure-sharing");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "dist" || f === "node_modules" ? [] : walk(join(d, f))) : [join(d, f)]));

describe("package hygiene", () => {
  const sources = walk(join(root, "src")).filter((f) => f.endsWith(".ts"));
  it("has sources", () => { expect(sources.length).toBeGreaterThan(8); });
  it("imports only relative files (zero runtime dependencies, not even the deep-links package)", () => {
    for (const f of sources) for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) expect({ f, spec: m[1], relative: m[1]!.startsWith(".") }).toEqual({ f, spec: m[1], relative: true });
  });
  it("reads no environment, storage, clipboard, network or console and builds no URL itself", () => {
    for (const f of sources) expect({ f, hit: /process\.env|localStorage|AsyncStorage|SecureStore|navigator\.|fetch\(|XMLHttpRequest|new URL\(|console\.|https?:\/\//.test(readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")) }).toEqual({ f, hit: false });
  });
  it("package.json: no dependencies, name, version, exports", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.dependencies).toBeUndefined(); expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.name).toBe("@kiorly/secure-sharing"); expect(pkg.version).toBe(SDK_VERSION);
    expect(Object.keys(pkg.exports)).toEqual([".", "./package.json"]);
  });
  it("constants", () => { expect(SECURE_SHARING_FLAG).toBe("kuxf.secure_sharing"); expect(SHARE_CONTRACT_VERSION).toBe(1); expect(API_VERSION).toBe(1); });
});

describe("policy mirrors the server (these numbers are pinned in kiorly-backend-components share-token spec too)", () => {
  it("bounds", () => {
    expect(SHARE_POLICY.general).toEqual({ defaultTtlSeconds: 86400, maxTtlSeconds: 259200, defaultMaxAccesses: 5, maxAccesses: 20 });
    expect(SHARE_POLICY.clinical).toEqual({ defaultTtlSeconds: 14400, maxTtlSeconds: 86400, defaultMaxAccesses: 3, maxAccesses: 5 });
    expect([SHARE_POLICY.minTtlSeconds, SHARE_POLICY.maxFailedCodeAttempts, SHARE_POLICY.grantTtlSeconds, SHARE_POLICY.codeLength]).toEqual([60, 5, 600, 26]);
    expect(SHARE_POLICY.clinical.maxTtlSeconds).toBeLessThan(SHARE_POLICY.general.maxTtlSeconds);
  });
});

describe("messages: ar, en, fr, es, every key, nothing blank, nothing sensitive", () => {
  it("every locale has every key and no extra", () => {
    for (const l of SHARE_LOCALES) { expect(Object.keys(SHARE_MESSAGES[l]).sort()).toEqual([...SHARE_MESSAGE_KEYS].sort()); for (const k of SHARE_MESSAGE_KEYS) expect(createMessages(l)(k).trim().length).toBeGreaterThan(3); }
  });
  it("Arabic is Arabic script, other locales differ from English, no message holds a placeholder or a digit-heavy id", () => {
    for (const k of SHARE_MESSAGE_KEYS) {
      expect(/[\u0600-\u06FF]/.test(SHARE_MESSAGES.ar[k])).toBe(true);
      for (const l of ["fr", "es"] as const) expect(SHARE_MESSAGES[l][k]).not.toBe(SHARE_MESSAGES.en[k]);
      for (const l of SHARE_LOCALES) expect(/[{}<>]|\$\{|shr_|grt_/.test(SHARE_MESSAGES[l][k])).toBe(false);
    }
  });
  it("an unknown locale falls back to English text, never a key", () => { expect(createMessages("de" as never)("share.revoked")).toBe(SHARE_MESSAGES.en["share.revoked"]); });
});

describe("code and secret helpers", () => {
  it("normalise and format round trip; look-alikes map; garbage is null", () => {
    expect(normalizeCode(formatCode("ABCDEFGHJKMNPQRSTVWXYZ0123"))).toBe("ABCDEFGHJKMNPQRSTVWXYZ0123");
    expect(normalizeCode("abcdefghjkmnpqrstvwxyz01il")).toBe("ABCDEFGHJKMNPQRSTVWXYZ0111");
    for (const bad of ["", "x", "U".repeat(26), 5, null, undefined, "A".repeat(100)]) expect(normalizeCode(bad)).toBeNull();
  });
  it("non-once secrets can be read repeatedly until cleared; clear is final", () => {
    const s = createSecret("v", { once: false }); expect(s.reveal()).toBe("v"); expect(s.reveal()).toBe("v"); s.clear(); expect(() => s.reveal()).toThrow("SHARE_SECRET_CONSUMED");
    expect(Object.keys(s)).not.toContain("toJSON");
  });
});
