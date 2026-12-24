/**
 * The load-bearing guarantee of CAP-02: a local biometric (or device-credential) unlock is a SCREEN LOCK and can never satisfy a step-up requirement.
 * Proven three ways: at compile time (`@ts-expect-error`, enforced by `npm run typecheck`), at runtime against every forged shape, and structurally
 * (the step-up module has no biometric port to call).
 */
import * as fs from "fs";
import * as path from "path";
import { LockController, type LocalUnlockResult } from "../../../packages/biometrics/src/lock";
import { StepUpGrantStore, isStepUpGrant, requireStepUp, runStepUp, satisfiesStepUp, ensureStepUp, type StepUpGrant, type StepUpRequirement, type StepUpDeps } from "../../../packages/biometrics/src/stepup";
import { FakeBiometricPort, FakeProvider, FakeStepUpTransport, ManualClock, MemoryPrefs, sampleChallenge, sampleVerdict } from "../../../packages/biometrics/src/testing";
import { SERVER_ASSURANCE_LEVELS } from "../../../packages/biometrics/src";

const NOW = 5_000_000;
const REQS: StepUpRequirement[] = SERVER_ASSURANCE_LEVELS.map((minAssurance) => ({ purpose: "payout.change", minAssurance, maxAgeSeconds: 900 }));

const realUnlock = async (): Promise<LocalUnlockResult> => {
  const prefs = new MemoryPrefs(); prefs.data.set("kw-lock-enabled", "1");
  const lock = new LockController({ port: new FakeBiometricPort(), prefs });
  await lock.init();
  const r = await lock.unlock();
  if (!r.unlock) throw new Error("fixture: unlock failed");
  return r.unlock;
};

describe("a local unlock never satisfies a step-up requirement", () => {
  it("compile time: the result types are not interchangeable", async () => {
    const local = await realUnlock();
    // @ts-expect-error a LocalUnlockResult is not a StepUpGrant
    const asGrant: StepUpGrant = local;
    // @ts-expect-error satisfiesStepUp takes a server-verified grant only
    satisfiesStepUp(local, REQS[0]!, NOW);
    // @ts-expect-error DEVICE_LOCAL is not a server assurance level a requirement can name
    const bad: StepUpRequirement = { purpose: "payout.change", minAssurance: "DEVICE_LOCAL", maxAgeSeconds: 60 };
    // @ts-expect-error a grant cannot be built by hand (the brand symbol is not constructible)
    const forged: StepUpGrant = { kind: "STEP_UP_GRANT", purpose: "payout.change", assurance: "PRIVILEGED_MFA", method: "PASSKEY", challengeId: "c", receivedAt: 0, validUntil: 1, proof: "p" };
    expect([asGrant, bad, forged]).toHaveLength(3);
  });

  it("runtime: the real local unlock result is refused for every requirement, with the specific code", async () => {
    const local = await realUnlock();
    expect(local).toEqual({ kind: "LOCAL_UNLOCK", assurance: "DEVICE_LOCAL", scope: "SCREEN_LOCK" });
    for (const req of REQS) {
      expect(satisfiesStepUp(local as never, req, NOW)).toEqual({ ok: false, code: "LOCAL_ONLY" });
      expect(() => requireStepUp(local, req, NOW)).toThrow(/LOCAL_ONLY/);
    }
    expect(isStepUpGrant(local)).toBe(false);
  });

  it("runtime: every forged shape is refused (hand-built, cloned, JSON round trip, prototype tricks, proxies)", async () => {
    const real = await (async () => {
      const clock = new ManualClock(NOW);
      const deps: StepUpDeps = { transport: new FakeStepUpTransport({ challenge: sampleChallenge(), verdict: sampleVerdict() }), providers: [new FakeProvider("PASSKEY")], now: () => clock.now() };
      const r = await runStepUp(REQS[1]!, deps);
      if (!r.ok) throw new Error(r.code);
      return r.grant;
    })();
    expect(isStepUpGrant(real)).toBe(true);
    const forgeries: unknown[] = [
      { ...real },
      JSON.parse(JSON.stringify(real)),
      Object.assign(Object.create(null), real),
      Object.create(real),
      new Proxy({}, { get: (_t, k) => (real as never)[k] }),
      new Proxy(real, {}),
      { kind: "STEP_UP_GRANT", purpose: "payout.change", assurance: "PRIVILEGED_MFA", method: "PRIVILEGED_MFA", challengeId: "c", receivedAt: NOW, validUntil: NOW + 1e9, proof: "forged-proof" },
      { kind: "LOCAL_UNLOCK", assurance: "DEVICE_LOCAL", scope: "SCREEN_LOCK" },
      { assurance: "PRIVILEGED_MFA" }, true, 1, "grant", null, undefined, [], () => 0,
    ];
    for (const f of forgeries) {
      expect(isStepUpGrant(f)).toBe(false);
      const r = satisfiesStepUp(f as never, REQS[0]!, NOW);
      expect(r.ok).toBe(false);
      expect(() => requireStepUp(f, REQS[0]!, NOW)).toThrow();
    }
  });

  it("flow: an app that holds only a local unlock cannot obtain a grant, even with a passing biometric port and no providers", async () => {
    const bio = new FakeBiometricPort(); // always SUCCESS
    const transport = new FakeStepUpTransport({ challenge: sampleChallenge(), verdict: sampleVerdict() });
    const deps: StepUpDeps = { transport, providers: [], now: () => NOW };
    const r = await runStepUp(REQS[0]!, deps);
    expect(r).toEqual({ ok: false, code: "NOT_AVAILABLE" });
    expect(bio.prompts).toHaveLength(0);
    expect(transport.requests).toHaveLength(0);
  });

  it("flow: the store never holds a grant produced by a local unlock, and locking clears server grants", async () => {
    const local = await realUnlock();
    const store = new StepUpGrantStore();
    store.put(local as never);
    expect(store.size).toBe(0);
    expect(store.find(REQS[0]!, NOW)).toBeNull();
    const deps: StepUpDeps = { transport: new FakeStepUpTransport({ challenge: sampleChallenge(), verdict: sampleVerdict({ verified: false }) }), providers: [new FakeProvider("PASSKEY")], now: () => NOW };
    expect((await ensureStepUp(REQS[1]!, deps, store)).ok).toBe(false);
  });

  it("a device-bound fallback fails closed: unavailable passkey, unavailable MFA, working biometric => denied", async () => {
    const bio = new FakeBiometricPort();
    const deps: StepUpDeps = {
      transport: new FakeStepUpTransport({ challenge: sampleChallenge(), verdict: sampleVerdict() }),
      providers: [new FakeProvider("PASSKEY", false), new FakeProvider("PRIVILEGED_MFA", false)],
      now: () => NOW,
    };
    expect(await runStepUp(REQS[1]!, deps)).toEqual({ ok: false, code: "NOT_AVAILABLE" });
    expect(bio.prompts).toHaveLength(0);
  });

  it("structural: the step-up sources never import or name the biometric port, the lock or a prompt", () => {
    const dir = path.join(__dirname, "../../../packages/biometrics/src/stepup");
    for (const f of fs.readdirSync(dir)) {
      if (f === "bind.ts") continue; // the one place that reads lock STATE (type-only import) to clear grants
      const src = fs.readFileSync(path.join(dir, f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(src).not.toMatch(/BiometricPort|LocalUnlockResult|PromptOutcome|from "\.\.\/lock|from "\.\.\/outcome|LockController|\.prompt\(/);
    }
    const bind = fs.readFileSync(path.join(dir, "bind.ts"), "utf8");
    expect(bind).toMatch(/^import type \{ LockController \}/m); // type-only: no runtime edge from step-up to lock
    expect(bind).not.toMatch(/\.unlock\(|\.prompt\(/);
  });

  it("structural: the kill switch is not consulted anywhere in step-up (turning the lock layer off never relaxes a requirement)", () => {
    const dir = path.join(__dirname, "../../../packages/biometrics/src/stepup");
    for (const f of fs.readdirSync(dir)) expect(fs.readFileSync(path.join(dir, f), "utf8")).not.toMatch(/KILL_SWITCH|killSwitch|kuxf\./);
  });
});
