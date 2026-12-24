import {
  StepUpGrantStore, ensureStepUp, isStepUpGrant, parseChallenge, parseVerdict, requireStepUp, runStepUp, satisfiesStepUp, validateRequirement,
  StepUpRequiredError, STEP_UP_DENIAL_CODES, bindGrantsToLock, type StepUpDeps, type StepUpRequirement,
} from "../../../packages/biometrics/src/stepup";
import { LockController } from "../../../packages/biometrics/src/lock";
import { FakeBiometricPort, FakeProvider, FakeStepUpTransport, ManualClock, MemoryPrefs, sampleChallenge, sampleVerdict } from "../../../packages/biometrics/src/testing";

const REQ: StepUpRequirement = { purpose: "payout.change", minAssurance: "PASSKEY_UV", maxAgeSeconds: 300 };

const setup = (o: { challenge?: unknown; verdict?: unknown; providers?: FakeProvider[]; timeoutMs?: number } = {}) => {
  const clock = new ManualClock();
  const transport = new FakeStepUpTransport({ challenge: "challenge" in o ? o.challenge : sampleChallenge(), verdict: "verdict" in o ? o.verdict : sampleVerdict() });
  const passkey = new FakeProvider("PASSKEY");
  const deps: StepUpDeps = { transport, providers: o.providers ?? [passkey], now: () => clock.now(), timeoutMs: o.timeoutMs };
  return { clock, transport, passkey, deps };
};

describe("requirement validation", () => {
  it("accepts a closed-vocabulary purpose, a server level and 1..900 seconds", () => {
    expect(validateRequirement(REQ)).toBe(true);
    for (const bad of [
      { ...REQ, minAssurance: "DEVICE_LOCAL" }, { ...REQ, minAssurance: "NONE" }, { ...REQ, minAssurance: undefined },
      { ...REQ, maxAgeSeconds: 0 }, { ...REQ, maxAgeSeconds: 901 }, { ...REQ, maxAgeSeconds: 1.5 }, { ...REQ, maxAgeSeconds: "60" },
      { ...REQ, purpose: "Payout Change" }, { ...REQ, purpose: "" }, { ...REQ, purpose: "a".repeat(80) }, null, undefined, "x",
    ]) expect(validateRequirement(bad)).toBe(false);
  });
});

describe("challenge and verdict parsing is strict", () => {
  it("accepts the sample and drops unknown fields", () => {
    const c = parseChallenge({ ...sampleChallenge(), extra: "x" });
    expect(c).not.toBeNull(); expect(c).not.toHaveProperty("extra");
  });
  it.each([
    ["no id", { challengeId: undefined }], ["bad id chars", { challengeId: "a b" }], ["unknown level", { minAssurance: "DEVICE_LOCAL" }], ["no methods", { allowedMethods: [] }],
    ["unknown method", { allowedMethods: ["FACE"] }], ["short nonce", { nonce: "abc" }], ["zero ttl", { ttlSeconds: 0 }], ["huge ttl", { ttlSeconds: 100000 }],
    ["string ttl", { ttlSeconds: "120" }], ["options not a string", { passkeyRequestOptionsJson: { a: 1 } }], ["bad purpose", { purpose: "Not Valid" }],
  ])("rejects a challenge with %s", (_n, over) => { expect(parseChallenge({ ...sampleChallenge(), ...over })).toBeNull(); });
  it("rejects non-objects", () => { for (const v of [null, undefined, "x", 3, [], true]) expect(parseChallenge(v)).toBeNull(); });

  it("verdict: only verified === true with a consistent method and level parses", () => {
    expect(parseVerdict(sampleVerdict()).kind).toBe("VERDICT");
    expect(parseVerdict(sampleVerdict({ verified: false })).kind).toBe("REJECTED");
    for (const v of [{ verified: "true" }, { verified: 1 }, { verified: undefined }, { assurance: "DEVICE_LOCAL" }, { assurance: "PRIVILEGED_MFA" }, { method: "PRIVILEGED_MFA" }, { method: "FACE" },
      { ttlSeconds: 0 }, { ttlSeconds: 901 }, { proof: "short" }, { proof: "x".repeat(5000) }, { challengeId: "" }, { purpose: "Bad Purpose" }]) {
      expect(parseVerdict(sampleVerdict(v)).kind).toBe("INVALID");
    }
    expect(parseVerdict(null).kind).toBe("INVALID");
    expect(parseVerdict(sampleVerdict({ method: "PRIVILEGED_MFA", assurance: "PRIVILEGED_MFA" })).kind).toBe("VERDICT");
  });
});

describe("happy path", () => {
  it("passkey assertion verified by the server mints a grant that satisfies the requirement", async () => {
    const { deps, transport, passkey, clock } = setup();
    const r = await runStepUp(REQ, deps);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("unreachable");
    expect(isStepUpGrant(r.grant)).toBe(true);
    expect(r.grant).toMatchObject({ kind: "STEP_UP_GRANT", purpose: "payout.change", assurance: "PASSKEY_UV", method: "PASSKEY", challengeId: "ch-0001" });
    expect(transport.requests).toEqual([REQ]);
    expect(transport.assertions).toEqual([{ challengeId: "ch-0001", method: "PASSKEY", response: "assertion-opaque-value" }]);
    expect(passkey.calls).toBe(1);
    expect(satisfiesStepUp(r.grant, REQ, clock.now())).toEqual({ ok: true, code: "OK" });
    expect(requireStepUp(r.grant, REQ, clock.now())).toBe("server-signed-proof-sample");
  });
  it("the privileged MFA pool satisfies a PRIVILEGED_MFA requirement", async () => {
    const mfa = new FakeProvider("PRIVILEGED_MFA");
    const { deps, clock } = setup({ providers: [mfa], challenge: sampleChallenge({ minAssurance: "PRIVILEGED_MFA", allowedMethods: ["PRIVILEGED_MFA"] }), verdict: sampleVerdict({ method: "PRIVILEGED_MFA", assurance: "PRIVILEGED_MFA" }) });
    const req = { ...REQ, minAssurance: "PRIVILEGED_MFA" as const };
    const r = await runStepUp(req, deps);
    expect(r.ok).toBe(true);
    if (r.ok) expect(satisfiesStepUp(r.grant, req, clock.now()).ok).toBe(true);
  });
  it("a higher level than required also satisfies; the server may raise the bar", async () => {
    const { deps } = setup({ challenge: sampleChallenge({ minAssurance: "PASSKEY_UV" }), verdict: sampleVerdict({ assurance: "PASSKEY_UV" }) });
    expect((await runStepUp({ ...REQ, minAssurance: "PASSKEY_UP" }, deps)).ok).toBe(true);
  });
});

describe("fail closed: every non-success is a denial", () => {
  const code = async (o: Parameters<typeof setup>[0]) => { const r = await runStepUp(REQ, setup(o).deps); return r.ok ? "GRANTED" : r.code; };

  it("invalid requirement", async () => { expect((await runStepUp({ ...REQ, minAssurance: "DEVICE_LOCAL" } as never, setup().deps))).toEqual({ ok: false, code: "INVALID_REQUIREMENT" }); });
  it("no provider at all, or none available: NOT_AVAILABLE, and the transport is never contacted", async () => {
    const a = setup({ providers: [] }); expect(await runStepUp(REQ, a.deps)).toEqual({ ok: false, code: "NOT_AVAILABLE" }); expect(a.transport.requests).toHaveLength(0);
    const b = setup({ providers: [new FakeProvider("PASSKEY", false)] }); expect(await runStepUp(REQ, b.deps)).toEqual({ ok: false, code: "NOT_AVAILABLE" }); expect(b.transport.requests).toHaveLength(0);
  });
  it("a provider whose isAvailable throws counts as unavailable", async () => {
    const p = new FakeProvider("PASSKEY"); p.isAvailable = async () => { throw new Error("native"); };
    expect(await code({ providers: [p] })).toBe("NOT_AVAILABLE");
  });
  it("a method that can never reach the required level is skipped (passkey cannot satisfy PRIVILEGED_MFA)", async () => {
    const a = setup({ providers: [new FakeProvider("PASSKEY")] });
    expect(await runStepUp({ ...REQ, minAssurance: "PRIVILEGED_MFA" }, a.deps)).toEqual({ ok: false, code: "NOT_AVAILABLE" });
  });
  it("challenge request fails or is malformed", async () => {
    expect(await code({ challenge: new Error("network") })).toBe("CHALLENGE_FAILED");
    expect(await code({ challenge: { nope: true } })).toBe("CHALLENGE_INVALID");
    expect(await code({ challenge: sampleChallenge({ purpose: "staff.role.grant" }) })).toBe("CHALLENGE_INVALID"); // purpose swap
    expect(await code({ challenge: sampleChallenge({ minAssurance: "PASSKEY_UP" }) })).toBe("CHALLENGE_INVALID"); // server tried to LOWER the bar
  });
  it("the server only offers a method we cannot run", async () => {
    expect(await code({ challenge: sampleChallenge({ allowedMethods: ["PRIVILEGED_MFA"] }) })).toBe("NOT_AVAILABLE");
  });
  it("assertion cancelled, unavailable, throwing or malformed", async () => {
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, { kind: "CANCELLED" })] })).toBe("CANCELLED");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, { kind: "UNAVAILABLE" })] })).toBe("NOT_AVAILABLE");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, new Error("OS dialog failed"))] })).toBe("ASSERTION_FAILED");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, { kind: "ASSERTION", response: "" })] })).toBe("ASSERTION_FAILED");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, { kind: "ASSERTION" })] })).toBe("ASSERTION_FAILED");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, { success: true })] })).toBe("ASSERTION_FAILED");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, { kind: "ASSERTION", response: "x".repeat(20_000) })] })).toBe("ASSERTION_FAILED");
    expect(await code({ providers: [new FakeProvider("PASSKEY", true, null)] })).toBe("ASSERTION_FAILED");
  });
  it("the challenge expires while the user is still at the passkey prompt", async () => {
    const s = setup();
    s.passkey.getAssertion = async () => { s.clock.advance(121_000); return { kind: "ASSERTION", response: "assertion-opaque-value" }; };
    expect(await runStepUp(REQ, s.deps)).toEqual({ ok: false, code: "CHALLENGE_EXPIRED" });
    expect(s.transport.assertions).toHaveLength(0); // nothing sent for an expired challenge
  });
  it("a clock that moves backwards during the prompt is treated as expired", async () => {
    const s = setup();
    s.passkey.getAssertion = async () => { s.clock.advance(-5_000); return { kind: "ASSERTION", response: "assertion-opaque-value" }; };
    expect(await runStepUp(REQ, s.deps)).toEqual({ ok: false, code: "CHALLENGE_EXPIRED" });
  });
  it("verify call fails", async () => { expect(await code({ verdict: new Error("500") })).toBe("VERIFY_FAILED"); });
  it("server says no", async () => { expect(await code({ verdict: sampleVerdict({ verified: false }) })).toBe("VERDICT_REJECTED"); });
  it("malformed verdicts are denied, including truthy-but-not-true", async () => {
    for (const v of [null, {}, "ok", { verified: "true" }, { verified: 1 }, sampleVerdict({ assurance: "DEVICE_LOCAL" }), sampleVerdict({ proof: "" })]) expect(await code({ verdict: v })).toBe("VERDICT_INVALID");
  });
  it("verdict for another challenge, purpose or method is a mismatch", async () => {
    expect(await code({ verdict: sampleVerdict({ challengeId: "ch-9999" }) })).toBe("VERDICT_MISMATCH");
    expect(await code({ verdict: sampleVerdict({ purpose: "staff.role.grant" }) })).toBe("VERDICT_MISMATCH");
    expect(await code({ verdict: sampleVerdict({ method: "PRIVILEGED_MFA", assurance: "PRIVILEGED_MFA" }) })).toBe("VERDICT_MISMATCH");
  });
  it("a weaker level than the challenge asked for is refused even when the server called it verified", async () => {
    expect(await code({ verdict: sampleVerdict({ assurance: "PASSKEY_UP" }) })).toBe("ASSURANCE_TOO_LOW");
  });
  it("overall timeout aborts and denies", async () => {
    const s = setup({ timeoutMs: 20 });
    s.passkey.getAssertion = (_c?: unknown) => new Promise(() => { /* never answers */ });
    expect(await runStepUp(REQ, s.deps)).toEqual({ ok: false, code: "TIMEOUT" });
  });
  it("denial codes are a closed list", () => {
    expect(new Set(STEP_UP_DENIAL_CODES).size).toBe(STEP_UP_DENIAL_CODES.length);
  });
});

describe("grant lifetime and binding", () => {
  const grantFor = async (verdict: Record<string, unknown> = {}) => {
    const s = setup({ verdict: sampleVerdict(verdict) });
    const r = await runStepUp(REQ, s.deps);
    if (!r.ok) throw new Error(r.code);
    return { grant: r.grant, clock: s.clock, s };
  };
  it("expires at the smaller of server ttl and requirement age", async () => {
    const { grant, clock } = await grantFor({ ttlSeconds: 60 });
    clock.advance(59_000); expect(satisfiesStepUp(grant, REQ, clock.now()).ok).toBe(true);
    clock.advance(1_000); expect(satisfiesStepUp(grant, REQ, clock.now())).toEqual({ ok: false, code: "EXPIRED" });
  });
  it("a stricter requirement than the grant's age is not satisfied by an older grant", async () => {
    const { grant, clock } = await grantFor({ ttlSeconds: 300 });
    clock.advance(40_000);
    expect(satisfiesStepUp(grant, { ...REQ, maxAgeSeconds: 30 }, clock.now())).toEqual({ ok: false, code: "EXPIRED" });
    expect(satisfiesStepUp(grant, { ...REQ, maxAgeSeconds: 60 }, clock.now()).ok).toBe(true);
  });
  it("grant ttl never exceeds the requirement's maxAge", async () => {
    const s = setup({ verdict: sampleVerdict({ ttlSeconds: 900 }) });
    const r = await runStepUp({ ...REQ, maxAgeSeconds: 10 }, s.deps);
    if (!r.ok) throw new Error(r.code);
    expect(r.grant.validUntil - r.grant.receivedAt).toBe(10_000);
  });
  it("is bound to its purpose and its level", async () => {
    const { grant, clock } = await grantFor();
    expect(satisfiesStepUp(grant, { ...REQ, purpose: "staff.role.grant" }, clock.now())).toEqual({ ok: false, code: "PURPOSE_MISMATCH" });
    expect(satisfiesStepUp(grant, { ...REQ, minAssurance: "PRIVILEGED_MFA" }, clock.now())).toEqual({ ok: false, code: "ASSURANCE_TOO_LOW" });
  });
  it("a clock that moved before the grant, a non-finite clock or an invalid requirement is refused", async () => {
    const { grant, clock } = await grantFor();
    expect(satisfiesStepUp(grant, REQ, clock.now() - 1).code).toBe("CLOCK_INVALID");
    expect(satisfiesStepUp(grant, REQ, NaN).code).toBe("CLOCK_INVALID");
    expect(satisfiesStepUp(grant, { ...REQ, minAssurance: "DEVICE_LOCAL" } as never, clock.now()).code).toBe("INVALID_REQUIREMENT");
  });
  it("is immutable", async () => {
    const { grant } = await grantFor();
    expect(Object.isFrozen(grant)).toBe(true);
    expect(() => { "use strict"; (grant as { assurance: string }).assurance = "PRIVILEGED_MFA"; }).toThrow();
  });
  it("requireStepUp throws a typed error for anything that is not a satisfied grant", async () => {
    const { grant, clock } = await grantFor();
    clock.advance(10 * 60_000);
    expect(() => requireStepUp(grant, REQ, clock.now())).toThrow(StepUpRequiredError);
    expect(() => requireStepUp({}, REQ, clock.now())).toThrow(/NOT_A_GRANT/);
  });
});

describe("grant store and lock binding", () => {
  it("reuses a valid grant without a second server round trip, and runs again once it expired", async () => {
    const s = setup(); const store = new StepUpGrantStore();
    const a = await ensureStepUp(REQ, s.deps, store); const b = await ensureStepUp(REQ, s.deps, store);
    expect(a.ok && b.ok && a.grant === b.grant).toBe(true); expect(s.transport.requests).toHaveLength(1);
    s.clock.advance(301_000);
    const c = await ensureStepUp(REQ, s.deps, store);
    expect(c.ok).toBe(true); expect(s.transport.requests).toHaveLength(2);
  });
  it("a denied run stores nothing", async () => {
    const s = setup({ verdict: sampleVerdict({ verified: false }) }); const store = new StepUpGrantStore();
    expect((await ensureStepUp(REQ, s.deps, store)).ok).toBe(false); expect(store.size).toBe(0);
  });
  it("store refuses an object that is not a minted grant", () => {
    const store = new StepUpGrantStore();
    store.put({ kind: "STEP_UP_GRANT", purpose: "payout.change", assurance: "PRIVILEGED_MFA", validUntil: Infinity, receivedAt: 0, proof: "p" } as never);
    expect(store.size).toBe(0);
  });
  it("locking the app clears every grant", async () => {
    const s = setup(); const store = new StepUpGrantStore();
    const prefs = new MemoryPrefs(); prefs.data.set("kw-lock-enabled", "1");
    const lock = new LockController({ port: new FakeBiometricPort(), prefs, clock: s.clock });
    bindGrantsToLock(store, lock);
    await lock.init(); await lock.unlock();
    await ensureStepUp(REQ, s.deps, store); expect(store.size).toBe(1);
    lock.lockNow(); expect(store.size).toBe(0);
  });
});
