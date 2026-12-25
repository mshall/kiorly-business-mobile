import { CashError } from "./errors";
import { canonicalJson } from "./canonical";
import { assertMinorInt } from "./money";

export const CASH_AUDIT_GENESIS_HASH = "0".repeat(64);

export type CashAuditEventType =
  | "OFFLINE_CASH_PROVISIONAL_RECORDED"
  | "OFFLINE_CASH_SYNC_CONFIRMED"
  | "OFFLINE_CASH_DUPLICATE_IGNORED"
  | "OFFLINE_CASH_CONFLICT_PARKED"
  | "OFFLINE_CASH_REFUSED_FINAL"
  | "OFFLINE_CASH_DISCARD_CONFIRMED"
  | "OFFLINE_CASH_TENANT_MISMATCH_BLOCKED"
  | "OFFLINE_CASH_INVENTORY_CONFLICT_PARKED"
  | "OFFLINE_CASH_RECONCILED";

export type CashAuditHash = (canonicalText: string) => string;

export interface CashAuditDraft {
  readonly type: CashAuditEventType;
  readonly tenantId: string;
  readonly actorId: string;
  readonly occurredAtIso: string;
  readonly idempotencyKey?: string;
  readonly amountMinor?: number;
  readonly reasonCode?: string;
}

export interface CashAuditEntry {
  readonly sequence: number;
  readonly prevHash: string;
  readonly entryHash: string;
  readonly type: CashAuditEventType;
  readonly tenantId: string;
  readonly actorId: string;
  readonly occurredAtIso: string;
  readonly idempotencyKey?: string;
  readonly amountMinor?: number;
  readonly reasonCode?: string;
}

function checkDraft(draft: CashAuditDraft): void {
  if (!draft.tenantId || !draft.actorId || !draft.occurredAtIso || Number.isNaN(Date.parse(draft.occurredAtIso))) {
    throw new CashError("CASH_AUDIT_INVALID");
  }
  if (draft.idempotencyKey !== undefined && !draft.idempotencyKey) throw new CashError("CASH_AUDIT_INVALID");
  if (draft.reasonCode !== undefined && !/^[A-Z0-9_]{1,64}$/.test(draft.reasonCode)) throw new CashError("CASH_AUDIT_INVALID");
  if (draft.amountMinor !== undefined) assertMinorInt(draft.amountMinor);
}

function bodyOf(e: CashAuditEntry): string {
  return canonicalJson({
    sequence: e.sequence,
    prevHash: e.prevHash,
    type: e.type,
    tenantId: e.tenantId,
    actorId: e.actorId,
    occurredAtIso: e.occurredAtIso,
    ...(e.idempotencyKey !== undefined ? { idempotencyKey: e.idempotencyKey } : {}),
    ...(e.amountMinor !== undefined ? { amountMinor: e.amountMinor } : {}),
    ...(e.reasonCode !== undefined ? { reasonCode: e.reasonCode } : {}),
  });
}

export function appendCashAudit(prev: readonly CashAuditEntry[], draft: CashAuditDraft, hash: CashAuditHash): readonly CashAuditEntry[] {
  checkDraft(draft);
  const sequence = prev.length + 1;
  const prevHash = prev.length ? prev[prev.length - 1].entryHash : CASH_AUDIT_GENESIS_HASH;
  const partial: CashAuditEntry = { ...draft, sequence, prevHash, entryHash: "" };
  const entryHash = hash(bodyOf(partial));
  if (!entryHash) throw new CashError("CASH_AUDIT_INVALID");
  const entry = Object.freeze({ ...draft, sequence, prevHash, entryHash });
  return Object.freeze([...prev, entry]);
}

export function verifyCashAudit(entries: readonly CashAuditEntry[], hash: CashAuditHash): true {
  let prevHash = CASH_AUDIT_GENESIS_HASH;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.sequence !== i + 1 || e.prevHash !== prevHash || e.entryHash !== hash(bodyOf(e))) {
      throw new CashError("CASH_AUDIT_TAMPERED");
    }
    prevHash = e.entryHash;
  }
  return true;
}
