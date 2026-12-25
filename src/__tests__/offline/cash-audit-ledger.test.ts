import { createHash } from "node:crypto";
import {
  appendCashAudit, verifyCashAudit, CASH_AUDIT_GENESIS_HASH, CashError, canonicalJson,
  createCashRecognitionState, applyCashSyncToRecognition, getTenantRecognition, summarizeTenantCash, reconcileOfflineCashDrawer,
  type CashAuditDraft, type CashAuditEntry, type CashRecognitionEvent,
} from "../../../packages/offline/src/cash";

const sha = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");
const at = (sec: number) => new Date(Date.UTC(2026, 11, 26, 12, 0, sec)).toISOString();

const draft = (over: Partial<CashAuditDraft> = {}): CashAuditDraft => ({
  type: "OFFLINE_CASH_PROVISIONAL_RECORDED",
  tenantId: "t1",
  actorId: "u1",
  occurredAtIso: at(0),
  idempotencyKey: "k1",
  amountMinor: 1250,
  reasonCode: "CASH_RECORDED_OFFLINE",
  ...over,
});

const ev = (over: Partial<CashRecognitionEvent> = {}): CashRecognitionEvent => ({
  tenantId: "t1",
  idempotencyKey: "k1",
  outcome: "APPLIED",
  currency: "EGP",
  cashRetainedMinor: 1250,
  occurredAtIso: at(1),
  serverSaleId: "srv-1",
  ...over,
});

describe("immutable audit chain", () => {
  test("appends pure hash-linked frozen entries and verifies clean chain", () => {
    let entries: readonly CashAuditEntry[] = [];
    for (let i = 0; i < 4; i++) {
      const next = appendCashAudit(entries, draft({ idempotencyKey: `k${i}`, occurredAtIso: at(i) }), sha);
      expect(next.length).toBe(entries.length + 1);
      expect(Object.isFrozen(next)).toBe(true);
      expect(Object.isFrozen(next[next.length - 1])).toBe(true);
      entries = next;
    }
    expect(entries[0].prevHash).toBe(CASH_AUDIT_GENESIS_HASH);
    expect(entries[1].prevHash).toBe(entries[0].entryHash);
    expect(verifyCashAudit(entries, sha)).toBe(true);
  });

  test("detects amount tampering, chain reorder and deletion", () => {
    let entries: readonly CashAuditEntry[] = [];
    for (let i = 0; i < 3; i++) entries = appendCashAudit(entries, draft({ idempotencyKey: `k${i}`, amountMinor: 100 * (i + 1) }), sha);
    const tampered = entries.map((e, i) => (i === 1 ? { ...e, amountMinor: 9999 } : e));
    expect(() => verifyCashAudit(tampered, sha)).toThrow(CashError);
    expect(() => verifyCashAudit([...entries].reverse(), sha)).toThrow(CashError);
    expect(() => verifyCashAudit(entries.filter((_, i) => i !== 1), sha)).toThrow(CashError);
  });

  test("refuses free-text reason codes and bad amounts (no personal data in audit)", () => {
    for (const reasonCode of ["cash for ahmed", "lower", "REASON WITH SPACE", "X".repeat(65), ""]) {
      expect(() => appendCashAudit([], draft({ reasonCode }), sha)).toThrow(CashError);
    }
    expect(() => appendCashAudit([], draft({ amountMinor: 12.5 }), sha)).toThrow(CashError);
    expect(() => appendCashAudit([], draft({ tenantId: "" }), sha)).toThrow(CashError);
  });
});

describe("recognition ledger prevents duplicate financial recognition", () => {
  test("replays recognise a tenant+key once and leave state reference untouched on duplicates", () => {
    const s0 = createCashRecognitionState();
    const first = applyCashSyncToRecognition(s0, ev());
    expect(first.transition).toBe("FIRST_RECOGNITION");
    expect(first.recognitionAddedMinor).toBe(1250);
    let s = first.state;
    for (let i = 0; i < 10; i++) {
      const r = applyCashSyncToRecognition(s, ev({ outcome: i % 2 ? "DUPLICATE" : "APPLIED" }));
      expect(r.transition).toBe("DUPLICATE_IGNORED");
      expect(r.recognitionAddedMinor).toBe(0);
      expect(r.state).toBe(s);
    }
    expect(summarizeTenantCash(s, { tenantId: "t1", currency: "EGP" }).recognizedCashMinor).toBe(1250);
  });

  test("tenant and currency isolation in ledger and summary", () => {
    let s = createCashRecognitionState();
    s = applyCashSyncToRecognition(s, ev()).state;
    s = applyCashSyncToRecognition(s, ev({ tenantId: "t2" })).state;
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k-eur", currency: "EUR" })).state;
    expect(getTenantRecognition(s, "t1", "k1")?.recognizedCashMinor).toBe(1250);
    expect(summarizeTenantCash(s, { tenantId: "t1", currency: "EGP" }).recognizedCashMinor).toBe(1250);
    expect(summarizeTenantCash(s, { tenantId: "t2", currency: "EGP" }).recognizedCashMinor).toBe(1250);
    expect(summarizeTenantCash(s, { tenantId: "t1", currency: "EUR" }).recognizedCashMinor).toBe(1250);
    expect(() => applyCashSyncToRecognition(s, ev({ currency: "USD" }))).toThrow(CashError);
  });

  test("parked conflict contributes zero until server APPLIED, then once; late conflict after recognition never subtracts", () => {
    let s = applyCashSyncToRecognition(createCashRecognitionState(), ev({ outcome: "CONFLICT" })).state;
    expect(summarizeTenantCash(s, { tenantId: "t1", currency: "EGP" }).recognizedCashMinor).toBe(0);
    expect(summarizeTenantCash(s, { tenantId: "t1", currency: "EGP" }).parkedConflictCount).toBe(1);
    const applied = applyCashSyncToRecognition(s, ev({ outcome: "APPLIED" }));
    expect(applied.transition).toBe("RECOGNIZED_AFTER_PARKED");
    expect(applied.recognitionAddedMinor).toBe(1250);
    s = applied.state;
    const lateConflict = applyCashSyncToRecognition(s, ev({ outcome: "CONFLICT", resolved: true }));
    expect(lateConflict.transition).toBe("CONFLICT_AFTER_RECOGNIZED_IGNORED");
    expect(lateConflict.recognitionAddedMinor).toBe(0);
    expect(lateConflict.state).toBe(s);
    expect(summarizeTenantCash(lateConflict.state, { tenantId: "t1", currency: "EGP" }).recognizedCashMinor).toBe(1250);
  });

  test("manager DISCARD is final: later APPLIED or DUPLICATE replays never recognise money", () => {
    let s = applyCashSyncToRecognition(createCashRecognitionState(), ev({ outcome: "CONFLICT" })).state;
    const disc = applyCashSyncToRecognition(s, ev({ outcome: "CONFLICT", resolved: true, conflictId: "c1" }));
    expect(disc.transition).toBe("PARKED_TO_FINAL_DISCARD");
    s = disc.state;
    for (const outcome of ["APPLIED", "DUPLICATE"] as const) {
      const r = applyCashSyncToRecognition(s, ev({ outcome }));
      expect(r.transition).toBe("DUPLICATE_AFTER_DISCARD_BLOCKED");
      expect(r.recognitionAddedMinor).toBe(0);
      expect(r.requiresInvestigation).toBe(true);
      expect(r.record.status).toBe("FINAL_DISCARD");
      expect(r.record.recognizedCashMinor).toBe(0);
      expect(r.state).toBe(s);
    }
    expect(summarizeTenantCash(s, { tenantId: "t1", currency: "EGP" }).recognizedCashMinor).toBe(0);
  });

  test("server DUPLICATE ack on unseen key recognises once locally from server truth", () => {
    const r = applyCashSyncToRecognition(createCashRecognitionState(), ev({ outcome: "DUPLICATE" }));
    expect(r.record.status).toBe("RECOGNIZED");
    expect(r.recognitionAddedMinor).toBe(1250);
    const again = applyCashSyncToRecognition(r.state, ev({ outcome: "DUPLICATE" }));
    expect(again.recognitionAddedMinor).toBe(0);
  });
});

describe("cash drawer reconciliation", () => {
  test("separates recognised server cash, pending local cash and parked/discarded, computes exact integer variance", () => {
    let s = createCashRecognitionState();
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k1", cashRetainedMinor: 1250 })).state;
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k2", cashRetainedMinor: 2500 })).state;
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k3", outcome: "CONFLICT", cashRetainedMinor: 9000 })).state;
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k4", outcome: "CONFLICT", resolved: true, cashRetainedMinor: 7000 })).state;
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k5", cashRetainedMinor: 8888, tenantId: "other" })).state;
    s = applyCashSyncToRecognition(s, ev({ idempotencyKey: "k6", cashRetainedMinor: 7777, currency: "USD" })).state;
    const base = { tenantId: "t1", currency: "EGP", openingFloatMinor: 5000, localPendingCashRetainedMinor: 1000, state: s };
    const bal = reconcileOfflineCashDrawer({ ...base, countedPhysicalCashMinor: 9750 });
    expect(bal.recognizedServerCashMinor).toBe(3750);
    expect(bal.expectedPhysicalCashMinor).toBe(9750);
    expect(bal.varianceMinor).toBe(0);
    expect(bal.status).toBe("BALANCED");
    expect(bal.recognizedCount).toBe(2);
    expect(bal.parkedConflictCount).toBe(1);
    expect(bal.finalDiscardCount).toBe(1);
    expect(reconcileOfflineCashDrawer({ ...base, countedPhysicalCashMinor: 9800 }).status).toBe("OVER");
    const short = reconcileOfflineCashDrawer({ ...base, countedPhysicalCashMinor: 9700 });
    expect(short.status).toBe("SHORT");
    expect(short.varianceMinor).toBe(-50);
    expect(Object.isFrozen(bal)).toBe(true);
  });
  test("canonicalJson sorts keys deterministically", () => {
    expect(canonicalJson({ b: 1, a: [2, { y: 1, x: 2 }] })).toBe('{"a":[2,{"x":2,"y":1}],"b":1}');
  });
});
