import { SHARE_POLICY, createRecipientFlow, parseGrantResponse, parsePreview } from "../../../packages/secure-sharing/src";
import { CHALLENGE, CODE, FAR_FUTURE, GRANT, SHARE_ID, fakeTransport } from "./helpers";

const avail = (over: Record<string, unknown> = {}) => ({ v: 1, state: "available", category: "report", clinical: true, requiresCode: true, requiresVerification: true, expiresAt: 1_900_000_000_000, ...over });
const flow = (over: Parameters<typeof fakeTransport>[0] = {}, extra: { enabled?: () => boolean; now?: () => number } = {}) => {
  const f = fakeTransport(over);
  return { ...f, flow: createRecipientFlow({ transport: f.t, isEnabled: extra.enabled ?? (() => true), now: extra.now }) };
};

describe("parsePreview is strict (a field that is not in the contract could carry content)", () => {
  it("accepts the three shapes", () => {
    expect(parsePreview({ v: 1, state: "unavailable" })).toEqual({ state: "unavailable" });
    expect(parsePreview({ v: 1, state: "rate_limited", retryAfterSeconds: 4 })).toEqual({ state: "rate_limited", retryAfterSeconds: 4 });
    expect(parsePreview(avail())).toEqual({ state: "available", category: "report", clinical: true, requiresVerification: true, expiresAt: 1_900_000_000_000 });
  });
  it.each([
    ["name field", { ...avail(), patientName: "x" }], ["extra on unavailable", { v: 1, state: "unavailable", reason: "expired" }], ["bad category", avail({ category: "lab_result" })],
    ["clinical without verification", avail({ requiresVerification: false })], ["requiresCode false", avail({ requiresCode: false })], ["wrong version", { ...avail(), v: 2 }],
    ["missing field", { v: 1, state: "available", category: "document" }], ["array", []], ["string", "x"], ["null", null], ["class instance", Object.create({ v: 1 })], ["float expiry", avail({ expiresAt: 1.5 })],
  ])("refuses %s", (_n, raw) => { expect(() => parsePreview(raw)).toThrow("SHARE_BAD_RESPONSE"); });
  it("general content may skip verification", () => { expect(parsePreview(avail({ clinical: false, requiresVerification: false })).state).toBe("available"); });
});

describe("parseGrantResponse", () => {
  it("granted needs a well-formed grant; verification only where allowed", () => {
    expect(parseGrantResponse({ v: 1, status: "granted", grant: GRANT, expiresAt: 5 }, true)).toEqual({ result: { status: "granted", expiresAt: 5 }, grant: GRANT });
    expect(() => parseGrantResponse({ v: 1, status: "granted", grant: "x", expiresAt: 5 }, true)).toThrow("SHARE_BAD_RESPONSE");
    expect(() => parseGrantResponse({ v: 1, status: "granted", grant: GRANT, expiresAt: 5, name: "x" }, true)).toThrow("SHARE_BAD_RESPONSE");
    expect(parseGrantResponse({ v: 1, status: "verification_required", challengeId: CHALLENGE }, true).result.status).toBe("verification_required");
    expect(() => parseGrantResponse({ v: 1, status: "verification_required", challengeId: CHALLENGE }, false)).toThrow("SHARE_BAD_RESPONSE");
    expect(() => parseGrantResponse({ v: 1, status: "wat" }, true)).toThrow("SHARE_BAD_RESPONSE");
  });
});

describe("recipient flow: general share", () => {
  it("open -> code -> granted; the grant is a redacted secret, valid until its expiry, then gone", async () => {
    let t = 1_000;
    const { flow: f, calls } = flow({ preview: () => avail({ clinical: false, requiresVerification: false, category: "document" }), redeem: () => ({ v: 1, status: "granted", grant: GRANT, expiresAt: 2_000_000 }) }, { now: () => t });
    const s1 = await f.open(SHARE_ID);
    expect(s1).toMatchObject({ step: "needs_code", attemptsLeft: 5 });
    const s2 = await f.submitCode(`${CODE.slice(0, 4)}-${CODE.slice(4).toLowerCase()}`);
    expect(s2).toMatchObject({ step: "granted", expiresAt: 2_000_000 });
    expect(calls.redeem).toEqual([[SHARE_ID, CODE]]);
    const g = f.grant()!;
    expect(String(g)).toBe("[secret]"); expect(JSON.stringify({ g, s2 })).not.toContain(GRANT.slice(10));
    expect(g.reveal()).toBe(GRANT); expect(g.reveal()).toBe(GRANT);
    t = 2_000_000; expect(f.grant()).toBeNull();
    expect(g.consumed).toBe(true);
  });
  it("a malformed code never reaches the network and does not use an attempt", async () => {
    const { flow: f, calls } = flow();
    await f.open(SHARE_ID);
    const s = await f.submitCode("12345");
    expect(s).toMatchObject({ step: "needs_code", attemptsLeft: 5, messageKey: "share.code_wrong" });
    expect(calls.redeem).toHaveLength(0);
  });
  it("five denied codes end the flow (the server locks the share at the same count)", async () => {
    const { flow: f } = flow({ redeem: () => ({ v: 1, status: "denied" }) });
    await f.open(SHARE_ID);
    for (let i = 1; i < SHARE_POLICY.maxFailedCodeAttempts; i++) expect(await f.submitCode(CODE)).toMatchObject({ step: "needs_code", attemptsLeft: 5 - i, messageKey: "share.code_wrong" });
    expect(await f.submitCode(CODE)).toMatchObject({ step: "unavailable" });
    expect(f.grant()).toBeNull();
  });
  it("unavailable, rate limited, invalid handle and transport errors", async () => {
    expect(await flow({ preview: () => ({ v: 1, state: "unavailable" }) }).flow.open(SHARE_ID)).toMatchObject({ step: "unavailable", messageKey: "share.unavailable" });
    expect(await flow({ preview: () => ({ v: 1, state: "rate_limited", retryAfterSeconds: 7 }) }).flow.open(SHARE_ID)).toMatchObject({ step: "rate_limited", retryAfterSeconds: 7 });
    const bad = flow(); expect(await bad.flow.open("../../etc")).toMatchObject({ step: "unavailable" }); expect(bad.calls.preview).toHaveLength(0);
    expect(await flow({ preview: () => { throw new Error("net"); } }).flow.open(SHARE_ID)).toMatchObject({ step: "error" });
    expect(await flow({ preview: () => ({ v: 1, state: "available", extra: 1 }) as never }).flow.open(SHARE_ID)).toMatchObject({ step: "error" });
    const net = flow({ redeem: () => { throw new Error("net"); } }); await net.flow.open(SHARE_ID);
    expect(await net.flow.submitCode(CODE)).toMatchObject({ step: "needs_code", attemptsLeft: 5, messageKey: "share.error_generic" });
  });
  it("leave forgets everything; steps out of order do nothing", async () => {
    const { flow: f, calls } = flow({ preview: () => avail({ clinical: false, requiresVerification: false }) });
    expect(await f.submitCode(CODE)).toMatchObject({ step: "idle" }); expect(await f.submitProof("1")).toMatchObject({ step: "idle" });
    expect(calls.redeem).toHaveLength(0);
    await f.open(SHARE_ID); await f.submitCode(CODE);
    const g = f.grant()!; f.leave();
    expect(f.state().step).toBe("idle"); expect(f.grant()).toBeNull(); expect(g.consumed).toBe(true);
  });
});

describe("recipient flow: clinical share needs recipient verification", () => {
  const verifyFlow = (over: Parameters<typeof fakeTransport>[0] = {}) => flow({ redeem: () => ({ v: 1, status: "verification_required", challengeId: CHALLENGE }), ...over });
  it("the right code alone yields no grant; the proof does", async () => {
    const { flow: f, calls } = verifyFlow();
    await f.open(SHARE_ID);
    expect(await f.submitCode(CODE)).toMatchObject({ step: "needs_verification", messageKey: "share.verification_required" });
    expect(f.grant()).toBeNull();
    expect(await f.submitProof("482913")).toMatchObject({ step: "granted" });
    expect(calls.verify).toEqual([[CHALLENGE, "482913"]]);
    expect(f.grant()!.reveal()).toBe(GRANT);
  });
  it("wrong proofs count; five end the flow; empty and oversize proofs stay local", async () => {
    const { flow: f, calls } = verifyFlow({ verify: () => ({ v: 1, status: "denied" }) });
    await f.open(SHARE_ID); await f.submitCode(CODE);
    expect(await f.submitProof("")).toMatchObject({ step: "needs_verification", messageKey: "share.verification_failed" });
    expect(await f.submitProof("x".repeat(300))).toMatchObject({ step: "needs_verification" });
    expect(calls.verify).toHaveLength(0);
    for (let i = 1; i < SHARE_POLICY.maxFailedCodeAttempts; i++) expect(await f.submitProof("0")).toMatchObject({ step: "needs_verification", attemptsLeft: 5 - i });
    expect(await f.submitProof("0")).toMatchObject({ step: "unavailable" });
    expect(f.grant()).toBeNull();
  });
  it("a verify answer may not start another challenge", async () => {
    const { flow: f } = verifyFlow({ verify: () => ({ v: 1, status: "verification_required", challengeId: CHALLENGE }) });
    await f.open(SHARE_ID); await f.submitCode(CODE);
    expect(await f.submitProof("1")).toMatchObject({ step: "needs_verification", messageKey: "share.error_generic" });
  });
});

describe("kill switch kuxf.secure_sharing", () => {
  it("off at any step: disabled, grant dropped, no network call", async () => {
    let on = true;
    const { flow: f, calls } = flow({ preview: () => avail({ clinical: false, requiresVerification: false }) }, { enabled: () => on });
    await f.open(SHARE_ID); await f.submitCode(CODE);
    expect(f.grant()).not.toBeNull();
    on = false;
    expect(f.grant()).toBeNull();
    expect(await f.submitCode(CODE)).toMatchObject({ step: "disabled", messageKey: "share.disabled" });
    const before = calls.preview.length;
    expect(await f.open(SHARE_ID)).toMatchObject({ step: "disabled" });
    expect(calls.preview.length).toBe(before);
  });
  it("the server saying disabled ends the flow too", async () => {
    const { flow: f } = flow({ redeem: () => ({ v: 1, status: "disabled" }) });
    await f.open(SHARE_ID);
    expect(await f.submitCode(CODE)).toMatchObject({ step: "disabled" });
  });
});
