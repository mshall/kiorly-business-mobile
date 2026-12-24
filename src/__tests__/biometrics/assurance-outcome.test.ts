import { BIOMETRICS_VERSION, DEFAULT_GRACE_SECONDS, KILL_SWITCH_FLAG, LOCK_PREF_KEYS, MAX_STEP_UP_AGE_SECONDS, METHOD_LEVELS, SERVER_ASSURANCE_LEVELS, guardPort, isServerAssurance, meetsAssurance, sanitizeCapability, sanitizePromptOutcome, createLazyBiometricPort, UNAVAILABLE_CAPABILITY, type BiometricPort } from "../../../packages/biometrics/src";
import { createExpoBiometricPort, mapExpoResult, type ExpoLocalAuthLike } from "../../../packages/biometrics/src/expo";
import { FakeBiometricPort } from "../../../packages/biometrics/src/testing";
import * as fs from "fs";
import * as path from "path";

describe("constants", () => {
  it("version moves with package.json, flag and pref keys are the agreed ones", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../packages/biometrics/package.json"), "utf8"));
    expect(pkg.version).toBe(BIOMETRICS_VERSION);
    expect(KILL_SWITCH_FLAG).toBe("kuxf.biometrics");
    expect(LOCK_PREF_KEYS).toEqual({ enabled: "kw-lock-enabled", graceSeconds: "kw-lock-grace-s" });
    expect(DEFAULT_GRACE_SECONDS).toBe(30);
    expect(MAX_STEP_UP_AGE_SECONDS).toBe(900);
  });
});

describe("assurance levels", () => {
  it("orders server levels and compares only server levels", () => {
    expect(meetsAssurance("PRIVILEGED_MFA", "PASSKEY_UP")).toBe(true);
    expect(meetsAssurance("PASSKEY_UV", "PASSKEY_UV")).toBe(true);
    expect(meetsAssurance("PASSKEY_UP", "PASSKEY_UV")).toBe(false);
  });
  it("DEVICE_LOCAL and unknown values never meet any level, as actual or as minimum", () => {
    for (const bad of ["DEVICE_LOCAL", "NONE", "", undefined, null, 3, {}, "passkey_uv"]) {
      for (const lvl of SERVER_ASSURANCE_LEVELS) { expect(meetsAssurance(bad, lvl)).toBe(false); expect(meetsAssurance(lvl, bad)).toBe(false); }
      expect(isServerAssurance(bad)).toBe(false);
    }
  });
  it("methods can only produce their own levels", () => {
    expect(METHOD_LEVELS.PASSKEY).toEqual(["PASSKEY_UP", "PASSKEY_UV"]);
    expect(METHOD_LEVELS.PRIVILEGED_MFA).toEqual(["PRIVILEGED_MFA"]);
  });
});

describe("prompt outcomes carry no biometric data", () => {
  it("rebuilds the answer from the allowlist and drops every extra field", () => {
    const leaked = { code: "SUCCESS", template: "AAAA", fingerprintImage: "BBBB", score: 0.99, embedding: [1, 2, 3] };
    const clean = sanitizePromptOutcome(leaked);
    expect(clean).toEqual({ code: "SUCCESS" });
    expect(Object.keys(clean)).toEqual(["code"]);
    expect(JSON.stringify(clean)).not.toMatch(/AAAA|BBBB|0\.99|embedding/);
  });
  it("anything unknown is ERROR, never SUCCESS", () => {
    for (const raw of [undefined, null, "SUCCESS", 1, [], {}, { code: "success" }, { code: "OK" }, { success: true }]) expect(sanitizePromptOutcome(raw)).toEqual({ code: "ERROR" });
  });
  it("capability is rebuilt too; NONE or available:false is unavailable", () => {
    expect(sanitizeCapability({ available: true, strength: "STRONG", raw: "x" })).toEqual({ available: true, strength: "STRONG" });
    expect(sanitizeCapability({ available: true, strength: "bogus" })).toEqual({ available: true, strength: "UNKNOWN" });
    expect(sanitizeCapability({ available: true, strength: "NONE" })).toBe(UNAVAILABLE_CAPABILITY);
    expect(sanitizeCapability({ available: "yes", strength: "STRONG" })).toBe(UNAVAILABLE_CAPABILITY);
    expect(sanitizeCapability(null)).toBe(UNAVAILABLE_CAPABILITY);
  });
  it("a guarded port turns throws into ERROR / unavailable and strips leaks", async () => {
    const f = new FakeBiometricPort();
    f.script = [{ code: "SUCCESS", template: "T" }, new Error("native crash")];
    const g = guardPort(f);
    expect(await g.prompt({ messageKey: "k", allowDeviceCredential: true })).toEqual({ code: "SUCCESS" });
    expect(await g.prompt({ messageKey: "k", allowDeviceCredential: true })).toEqual({ code: "ERROR" });
    f.capability = async () => { throw new Error("x"); };
    expect(await g.capability()).toBe(UNAVAILABLE_CAPABILITY);
  });
});

describe("lazy native init", () => {
  it("does not load at creation, loads once on first use, and keeps the port", async () => {
    let loads = 0;
    const real = new FakeBiometricPort();
    const lazy = createLazyBiometricPort(async () => { loads++; return real; });
    expect(loads).toBe(0); expect(lazy.loaded()).toBe(false);
    await lazy.capability(); await lazy.prompt({ messageKey: "k", allowDeviceCredential: true }); await lazy.capability();
    expect(loads).toBe(1); expect(lazy.loaded()).toBe(true);
  });
  it("a failed load answers unavailable (no unlock) and retries next call", async () => {
    let n = 0;
    const lazy = createLazyBiometricPort(async () => { n++; if (n === 1) throw new Error("module missing"); return new FakeBiometricPort() as BiometricPort; });
    expect(await lazy.capability()).toBe(UNAVAILABLE_CAPABILITY);
    expect(await lazy.prompt({ messageKey: "k", allowDeviceCredential: true })).toEqual({ code: "SUCCESS" }); // second call loads fine
    expect(n).toBe(2);
  });
  it("while the load keeps failing the prompt is NOT_AVAILABLE, never SUCCESS", async () => {
    const lazy = createLazyBiometricPort(async () => { throw new Error("no"); });
    expect(await lazy.prompt({ messageKey: "k", allowDeviceCredential: true })).toEqual({ code: "NOT_AVAILABLE" });
  });
});

describe("Expo adapter mapping (structural, no import of the native module)", () => {
  const mod = (over: Partial<ExpoLocalAuthLike> = {}): ExpoLocalAuthLike => ({ hasHardwareAsync: async () => true, isEnrolledAsync: async () => true, getEnrolledLevelAsync: async () => 3, authenticateAsync: async () => ({ success: true }), ...over });
  it("maps result codes; unknown error is FAILED, a malformed result is ERROR", () => {
    expect(mapExpoResult({ success: true })).toEqual({ code: "SUCCESS" });
    expect(mapExpoResult({ success: false, error: "user_cancel" })).toEqual({ code: "CANCELLED" });
    expect(mapExpoResult({ success: false, error: "lockout" })).toEqual({ code: "LOCKOUT" });
    expect(mapExpoResult({ success: false, error: "not_enrolled" })).toEqual({ code: "NOT_ENROLLED" });
    expect(mapExpoResult({ success: false, error: "something_new" })).toEqual({ code: "FAILED" });
    expect(mapExpoResult({ success: false })).toEqual({ code: "FAILED" });
    expect(mapExpoResult(undefined)).toEqual({ code: "ERROR" });
    expect(mapExpoResult({ success: "true" })).toEqual({ code: "FAILED" });
  });
  it("capability classes and the web / missing hardware cases", async () => {
    expect(await createExpoBiometricPort(mod(), (k) => k).capability()).toEqual({ available: true, strength: "STRONG" });
    expect(await createExpoBiometricPort(mod({ getEnrolledLevelAsync: async () => 2 }), (k) => k).capability()).toEqual({ available: true, strength: "WEAK" });
    expect(await createExpoBiometricPort(mod({ getEnrolledLevelAsync: async () => 1 }), (k) => k).capability()).toEqual({ available: true, strength: "DEVICE_CREDENTIAL" });
    expect(await createExpoBiometricPort(mod({ getEnrolledLevelAsync: async () => 0 }), (k) => k).capability()).toBe(UNAVAILABLE_CAPABILITY);
    expect(await createExpoBiometricPort(mod({ getEnrolledLevelAsync: undefined }), (k) => k).capability()).toEqual({ available: true, strength: "UNKNOWN" });
    expect(await createExpoBiometricPort(mod({ isEnrolledAsync: async () => false }), (k) => k).capability()).toBe(UNAVAILABLE_CAPABILITY);
    expect(await createExpoBiometricPort(mod(), (k) => k, true).capability()).toBe(UNAVAILABLE_CAPABILITY);
    expect(await createExpoBiometricPort(mod(), (k) => k, true).prompt({ messageKey: "k", allowDeviceCredential: true })).toEqual({ code: "NOT_AVAILABLE" });
    expect(await createExpoBiometricPort(mod({ hasHardwareAsync: async () => { throw new Error("x"); } }), (k) => k).capability()).toBe(UNAVAILABLE_CAPABILITY);
  });
  it("passes the resolved message and the fallback flag, and never forwards extra result fields", async () => {
    const seen: unknown[] = [];
    const port = createExpoBiometricPort(mod({ authenticateAsync: async (o) => { seen.push(o); return { success: true, warning: "x", biometricToken: "SECRET" } as never; } }), (k) => `text:${k}`);
    const out = await port.prompt({ messageKey: "biometrics.prompt.unlock", allowDeviceCredential: false });
    expect(seen).toEqual([{ promptMessage: "text:biometrics.prompt.unlock", disableDeviceFallback: true }]);
    expect(out).toEqual({ code: "SUCCESS" });
    const failing = createExpoBiometricPort(mod({ authenticateAsync: async () => { throw new Error("native"); } }), (k) => k);
    expect(await failing.prompt({ messageKey: "k", allowDeviceCredential: true })).toEqual({ code: "ERROR" });
  });
});
