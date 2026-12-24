import { ConsentLedger, SignatureError, buildReceipt, buildRevocation, verifyEntryChain, verifyRevocation, isSignatureEnabled, isWithdrawalAllowed, KILL_SWITCH_KEY, type ConsentKey, type ConsentReceipt, type LedgerEntry } from "../../../packages/signature/src";
import { base } from "./fixtures";

const KEY: ConsentKey = { tenantRef: "org_ab12cd34ef", subjectRef: "subj_7f3a9c21d4", purpose: "RECORD_SHARING" };
const T0 = Date.UTC(2026, 11, 26, 10, 0, 0);
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SignatureError).code; } return null; };
const grant = (l: ConsentLedger, id: string, at = T0, extra: Partial<Parameters<typeof base>[0]> = {}) => {
  const r = buildReceipt(base({ receiptId: id, recordedAtMs: at, prevHash: l.headHash(KEY), ...extra }));
  l.append(r); return r;
};
const revoke = (l: ConsentLedger, r: ConsentReceipt, id: string, at = T0 + 60_000) => {
  const v = buildRevocation({ revocationId: id, receipt: r, revokedBy: { role: "SUBJECT", ref: r.subjectRef }, reason: "SUBJECT_WITHDREW", revokedAtMs: at, prevHash: l.headHash(KEY) }, { online: true });
  l.append(v); return v;
};

describe("grant and withdrawal", () => {
  it("none, then active after a grant, scoped", () => {
    const l = new ConsentLedger();
    expect(l.stateOf(KEY, T0).status).toBe("NONE");
    grant(l, "rcpt_0001a2b3c4");
    expect(l.stateOf(KEY, T0 + 1)).toMatchObject({ status: "ACTIVE", documentVersion: "3", scopes: ["demographics", "results"] });
    expect(l.allows(KEY, T0 + 1)).toBe(true);
    expect(l.allows(KEY, T0 + 1, "results")).toBe(true);
    expect(l.allows(KEY, T0 + 1, "specimen")).toBe(false);
  });
  it("withdrawal is effective at once, auditable, and records a reason code and who", () => {
    const l = new ConsentLedger();
    const r = grant(l, "rcpt_0001a2b3c4");
    const v = revoke(l, r, "revk_0001a2b3c4");
    expect(l.allows(KEY, v.revokedAt ? Date.parse(v.revokedAt) : 0)).toBe(false);
    expect(l.stateOf(KEY, T0 + 61_000)).toMatchObject({ status: "REVOKED", reason: "SUBJECT_WITHDREW" });
    expect(v).toMatchObject({ receiptId: r.receiptId, receiptHash: r.receiptHash, revokedBy: { role: "SUBJECT" }, label: "RECORDED_WITHDRAWAL", legalEquivalence: "NOT_ASSESSED" });
    expect(verifyRevocation(v).ok).toBe(true);
    expect(Object.keys(v)).not.toContain("note");
  });
  it("revocation is one way: no second revocation, no reactivation of the same receipt", () => {
    const l = new ConsentLedger();
    const r = grant(l, "rcpt_0001a2b3c4");
    revoke(l, r, "revk_0001a2b3c4");
    expect(code(() => revoke(l, r, "revk_0002a2b3c4", T0 + 120_000))).toBe("ALREADY_REVOKED");
    expect(code(() => l.append(r))).toBe("DUPLICATE_ENTRY");
    expect(l.stateOf(KEY, T0 + 200_000).status).toBe("REVOKED");
  });
  it("consent resumes only through a NEW receipt, and the old revocation stays on record", () => {
    const l = new ConsentLedger();
    const r1 = grant(l, "rcpt_0001a2b3c4");
    revoke(l, r1, "revk_0001a2b3c4");
    const r2 = grant(l, "rcpt_0002a2b3c4", T0 + 300_000, { document: { documentId: "record-sharing", version: "4", locale: "en", text: "New wording." } });
    expect(l.stateOf(KEY, T0 + 400_000)).toMatchObject({ status: "ACTIVE", receiptId: r2.receiptId, documentVersion: "4" });
    expect(l.entries(KEY).map((e) => ("revocationHash" in e ? "V" : "R"))).toEqual(["R", "V", "R"]);
    // withdrawing the new receipt does not touch the first one's record
    revoke(l, r2, "revk_0002a2b3c4", T0 + 500_000);
    expect(l.stateOf(KEY, T0 + 600_000).status).toBe("REVOKED");
  });
  it("expiry turns an active consent into EXPIRED", () => {
    const l = new ConsentLedger();
    grant(l, "rcpt_0001a2b3c4", T0, { expiresAtMs: T0 + 1000 });
    expect(l.stateOf(KEY, T0 + 999).status).toBe("ACTIVE");
    expect(l.stateOf(KEY, T0 + 1000).status).toBe("EXPIRED");
    expect(l.allows(KEY, T0 + 1000)).toBe(false);
  });
  it("keeps subjects, tenants and purposes apart", () => {
    const l = new ConsentLedger();
    grant(l, "rcpt_0001a2b3c4");
    expect(l.stateOf({ ...KEY, purpose: "AI_PROCESSING" }, T0).status).toBe("NONE");
    expect(l.stateOf({ ...KEY, tenantRef: "org_other12345" }, T0).status).toBe("NONE");
    expect(l.stateOf({ ...KEY, subjectRef: "subj_other12345" }, T0).status).toBe("NONE");
  });
});

describe("withdrawal rules", () => {
  const r = buildReceipt(base());
  const input = (over = {}) => ({ revocationId: "revk_0001a2b3c4", receipt: r, revokedBy: { role: "SUBJECT" as const, ref: r.subjectRef }, reason: "SUBJECT_WITHDREW" as const, revokedAtMs: T0 + 1000, ...over });
  it("needs a connection: offline class E, never queued as if it had happened", () => {
    expect(code(() => buildRevocation(input(), { online: false }))).toBe("WITHDRAWAL_REQUIRES_ONLINE");
    expect(code(() => buildRevocation(input(), undefined as never))).toBe("WITHDRAWAL_REQUIRES_ONLINE");
    expect(code(() => buildRevocation(input(), { online: "yes" as never }))).toBe("WITHDRAWAL_REQUIRES_ONLINE");
  });
  it("checks who withdrew against the reason and the receipt", () => {
    expect(code(() => buildRevocation(input({ revokedBy: { role: "SUBJECT", ref: "subj_other12345" } }), { online: true }))).toBe("REVOCATION_INVALID");
    expect(code(() => buildRevocation(input({ reason: "GUARDIAN_WITHDREW" }), { online: true }))).toBe("REVOCATION_INVALID");
    expect(code(() => buildRevocation(input({ reason: "free text reason" }), { online: true }))).toBe("REVOCATION_INVALID");
    expect(buildRevocation(input({ revokedBy: { role: "STAFF", ref: "staff_11bb22cc33" }, reason: "STAFF_RECORDED_REQUEST" }), { online: true }).revokedBy.role).toBe("STAFF");
  });
  it("cannot be dated before the receipt, and needs an intact receipt", () => {
    expect(code(() => buildRevocation(input({ revokedAtMs: T0 - 1 }), { online: true }))).toBe("TIME_INVALID");
    expect(code(() => buildRevocation(input({ receipt: { ...r, purpose: "AI_PROCESSING" } }), { online: true }))).toBe("RECEIPT_INVALID");
  });
  it("is not gated by the kill switch", () => {
    expect(isWithdrawalAllowed({ isEnabled: () => false })).toBe(true);
    const l = new ConsentLedger();
    const rc = grant(l, "rcpt_0001a2b3c4");
    expect(() => revoke(l, rc, "revk_0001a2b3c4")).not.toThrow(); // no flag is read anywhere in the ledger
  });
});

describe("ledger integrity", () => {
  it("refuses a chain break, an unknown receipt and entries from the wrong chain", () => {
    const l = new ConsentLedger();
    grant(l, "rcpt_0001a2b3c4");
    expect(code(() => l.append(buildReceipt(base({ receiptId: "rcpt_0002a2b3c4" }))))).toBe("CHAIN_BREAK"); // no prevHash although a head exists
    expect(code(() => l.append(buildReceipt(base({ receiptId: "rcpt_0003a2b3c4", prevHash: "a".repeat(64) }))))).toBe("CHAIN_BREAK");
    const stranger = buildReceipt(base({ receiptId: "rcpt_0009a2b3c4" }));
    const rev = buildRevocation({ revocationId: "revk_0009a2b3c4", receipt: stranger, revokedBy: { role: "SUBJECT", ref: stranger.subjectRef }, reason: "SUBJECT_WITHDREW", revokedAtMs: T0 + 5000, prevHash: l.headHash(KEY) }, { online: true });
    expect(code(() => l.append(rev))).toBe("UNKNOWN_RECEIPT");
  });
  it("refuses a tampered entry", () => {
    const l = new ConsentLedger();
    const r = buildReceipt(base());
    expect(code(() => l.append({ ...r, purpose: "AI_PROCESSING" }))).toBe("RECEIPT_INVALID");
  });
  it("returns copies: editing what you read changes nothing", () => {
    const l = new ConsentLedger();
    grant(l, "rcpt_0001a2b3c4");
    const e = l.entries(KEY) as ConsentReceipt[]; e[0].purpose = "HACKED"; e[0].scopes.push("x");
    expect(l.entries(KEY)[0]).toMatchObject({ purpose: "RECORD_SHARING" });
    expect(l.verifyChain().ok).toBe(true);
  });
  it("verifyEntryChain finds an edited, removed or reordered stored row", () => {
    const l = new ConsentLedger();
    const r1 = grant(l, "rcpt_0001a2b3c4");
    revoke(l, r1, "revk_0001a2b3c4");
    grant(l, "rcpt_0002a2b3c4", T0 + 300_000);
    const rows = l.entries(KEY) as LedgerEntry[];
    expect(verifyEntryChain(rows)).toEqual({ ok: true });
    expect(verifyEntryChain([rows[0], rows[2]]).ok).toBe(false); // removed the withdrawal
    expect(verifyEntryChain([rows[1], rows[0], rows[2]]).ok).toBe(false); // reordered
    const edited = JSON.parse(JSON.stringify(rows)) as LedgerEntry[]; (edited[1] as { reason: string }).reason = "STAFF_RECORDED_REQUEST";
    expect(verifyEntryChain(edited)).toEqual({ ok: false, badIndex: 1 });
  });
});

describe("kill switch", () => {
  it("defaults ON, explicit OFF disables, a throwing evaluator fails closed", () => {
    expect(KILL_SWITCH_KEY).toBe("kuxf.signature");
    expect(isSignatureEnabled(undefined)).toBe(true);
    expect(isSignatureEnabled({ isEnabled: () => undefined })).toBe(true);
    expect(isSignatureEnabled({ isEnabled: () => true })).toBe(true);
    expect(isSignatureEnabled({ isEnabled: (k) => (k === "kuxf.signature" ? false : true) })).toBe(false);
    expect(isSignatureEnabled({ isEnabled: () => { throw new Error("x"); } })).toBe(false);
  });
});
