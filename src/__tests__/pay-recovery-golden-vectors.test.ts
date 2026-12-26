import fs from "fs";
import path from "path";
import crypto from "crypto";
import vectors from "./pay-recovery-golden-vectors.json";
import {
  APPEAL_REASON_CODES, DISPUTE_REASON_CODES, buildProviderIdempotencyKey, formatMinorDisplay,
  payoutNetConsistent, providerHoldView, providerLegalGateForCountry, providerViewsFlagOn,
  runDisputeAttempt, runDownloadAttempt, validateReasonedDraft, type PayRecoveryApi, type PayActionResult,
} from "@/lib/providerPayRecoveryModel";

const EXPECTED_VECTOR_SHA256 = "3e2796652a70f4cc31c51657151fdcd3c2c64b80cee7b8b2192b1b3e56327170";

const runCase = async (c: { kind: string; input: any }): Promise<unknown> => {
  const inp = c.input as any;
  switch (c.kind) {
    case "flag":
      return providerViewsFlagOn(inp.omit ? undefined : inp.value);
    case "gate": {
      const r = providerLegalGateForCountry(inp.gate, inp.providerCountry);
      return { country: r.country, state: r.state, missingKeys: [...r.missingKeys] };
    }
    case "minorFormat":
      try { return { throws: false, value: formatMinorDisplay(inp.minor) }; } catch { return { throws: true }; }
    case "payout":
      try { return { throws: false, consistent: payoutNetConsistent(inp) }; } catch { return { throws: true }; }
    case "idempotency":
      try { return { throws: false, key: buildProviderIdempotencyKey(inp) }; } catch { return { throws: true }; }
    case "validate": {
      const allowed = inp.form === "appeal" ? APPEAL_REASON_CODES : DISPUTE_REASON_CODES;
      const r = validateReasonedDraft(inp.draft, allowed);
      return r.ok ? { ok: true, errorKind: "none" } : { ok: false, errorKind: r.errorLabelKey === "errorRef" ? "subject" : "reason" };
    }
    case "hold": {
      const r = providerHoldView(inp.hold);
      return { showClassAndReason: r.showClassAndReason, classLabelKey: r.classLabelKey, reasonLabelKey: r.reasonLabelKey, legalKey: r.legalKey };
    }
    case "attemptDispute": {
      const calls: unknown[] = [];
      const api: PayRecoveryApi = {
        getProviderSnapshot: async () => { throw new Error("unused"); },
        downloadStatement: async () => ({ ok: false, code: "NOT_INTEGRATED" }),
        submitDispute: async (i) => { calls.push(i); return inp.apiResult as PayActionResult; },
        submitAppeal: async () => ({ ok: false, code: "NOT_INTEGRATED" }),
      };
      const r = await runDisputeAttempt(api, inp.draft);
      if (r.state === "validation") return { apiCalls: calls.length, outcome: { state: "validation", errorKind: r.errorLabelKey === "errorRef" ? "subject" : "reason" } };
      const sent = calls[0] as { idempotencyKey: string } | undefined;
      return { apiCalls: calls.length, outcome: { state: "done", ok: r.ok, code: r.code, idempotencyKey: sent ? sent.idempotencyKey : "" } };
    }
    case "attemptDownload": {
      const calls: unknown[] = [];
      const api: PayRecoveryApi = {
        getProviderSnapshot: async () => { throw new Error("unused"); },
        downloadStatement: async (i) => { calls.push(i); return inp.apiResult as PayActionResult; },
        submitDispute: async () => ({ ok: false, code: "NOT_INTEGRATED" }),
        submitAppeal: async () => ({ ok: false, code: "NOT_INTEGRATED" }),
      };
      const r = await runDownloadAttempt(api, { statementId: inp.statementId, providerRef: inp.providerRef });
      if (r.state === "validation") return { apiCalls: calls.length, outcome: { state: "validation" } };
      const sent = calls[0] as { idempotencyKey: string } | undefined;
      return { apiCalls: calls.length, outcome: { state: "done", ok: r.ok, code: r.code, idempotencyKey: sent ? sent.idempotencyKey : "" } };
    }
    default:
      throw new Error("UNKNOWN_VECTOR_KIND_" + c.kind);
  }
};

describe("W585-K7 golden conformance vectors (business-mobile)", () => {
  it("vector file sha256 matches pinned digest and has >=25 unique synthetic cases", () => {
    const raw = fs.readFileSync(path.resolve(__dirname, "pay-recovery-golden-vectors.json"));
    expect(crypto.createHash("sha256").update(raw).digest("hex")).toBe(EXPECTED_VECTOR_SHA256);
    expect(vectors.cases.length).toBe(38);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(25);
    expect(new Set(vectors.cases.map((c) => c.id)).size).toBe(38);
    expect(vectors.synthetic).toBe(true);
  });

  for (const c of vectors.cases) {
    it(`${c.id} (${c.kind}) conforms to golden expected output`, async () => {
      const actual = await runCase(c);
      expect(actual).toEqual(c.expected);
    });
  }
});
