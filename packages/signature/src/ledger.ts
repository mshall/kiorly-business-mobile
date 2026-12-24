import { HASH_DOMAIN, hashRecord } from "./canonical";
import { SignatureError, fail } from "./errors";
import { hashHex, isoTime, opaqueId, parseIso, party, purposeKey, type Party } from "./fields";
import { LEGAL_EQUIVALENCE, RECEIPT_SCHEMA, verifyReceipt, type ConsentReceipt } from "./receipt";

/**
 * Revocation and the append-only consent ledger.
 *  - Revocation is ONE-WAY: a revoked receipt is never active again. Consent resumes only through a NEW receipt (new id, new time, the text then in force).
 *  - Revocation is AUDITABLE: it is its own hashed record that names the receipt (id and hash), who withdrew, a reason CODE (no free text), and when.
 *  - Withdrawal needs a connection (offline class E): `buildRevocation` refuses to build one while offline, so a withdrawal is never queued as if it had taken effect.
 *  - The kill switch `kuxf.signature` never blocks withdrawal: nothing in this file reads a flag.
 */
export const REVOCATION_SCHEMA = "kiorly.consent-revocation/1" as const;
export const REVOCATION_LABEL = "RECORDED_WITHDRAWAL" as const;
export const REVOCATION_REASONS = ["SUBJECT_WITHDREW", "GUARDIAN_WITHDREW", "STAFF_RECORDED_REQUEST"] as const;
export type RevocationReason = (typeof REVOCATION_REASONS)[number];

export interface RevocationBody {
  schema: typeof REVOCATION_SCHEMA;
  revocationId: string; tenantRef: string; subjectRef: string; purpose: string;
  receiptId: string; receiptHash: string;
  revokedBy: Party; reason: RevocationReason;
  revokedAt: string; prevHash?: string;
  label: typeof REVOCATION_LABEL; legalEquivalence: typeof LEGAL_EQUIVALENCE;
}
export interface RevocationRecord extends RevocationBody { revocationHash: string }

export interface BuildRevocationInput {
  revocationId: string; receipt: ConsentReceipt; revokedBy: Party; reason: RevocationReason; revokedAtMs: number; prevHash?: string;
}
export type Connectivity = { online: boolean };

/** `connectivity.online` must be true. There is no offline path for withdrawal. */
export function buildRevocation(input: BuildRevocationInput, connectivity: Connectivity): RevocationRecord {
  if (connectivity?.online !== true) return fail("WITHDRAWAL_REQUIRES_ONLINE");
  const v = verifyReceipt(input.receipt);
  if (!v.ok) return fail("RECEIPT_INVALID");
  if (!(REVOCATION_REASONS as readonly string[]).includes(input.reason)) return fail("REVOCATION_INVALID");
  const by = party(input.revokedBy, ["SUBJECT", "GUARDIAN", "STAFF"]);
  const r = input.receipt;
  const okParty = by.role === "SUBJECT" ? by.ref === r.subjectRef && input.reason === "SUBJECT_WITHDREW"
    : by.role === "GUARDIAN" ? by.ref !== r.subjectRef && input.reason === "GUARDIAN_WITHDREW"
    : input.reason === "STAFF_RECORDED_REQUEST" && by.ref !== r.subjectRef;
  if (!okParty) return fail("REVOCATION_INVALID");
  const revokedAt = isoTime(input.revokedAtMs);
  if (input.revokedAtMs < parseIso(r.recordedAt)) return fail("TIME_INVALID");
  const body: RevocationBody = {
    schema: REVOCATION_SCHEMA, revocationId: opaqueId(input.revocationId), tenantRef: r.tenantRef, subjectRef: r.subjectRef, purpose: purposeKey(r.purpose),
    receiptId: r.receiptId, receiptHash: r.receiptHash, revokedBy: by, reason: input.reason, revokedAt,
    ...(input.prevHash !== undefined ? { prevHash: hashHex(input.prevHash) } : {}),
    label: REVOCATION_LABEL, legalEquivalence: LEGAL_EQUIVALENCE,
  };
  return { ...body, revocationHash: hashRecord(HASH_DOMAIN.revocation, body) };
}

const REV_KEYS = new Set(["schema", "revocationId", "tenantRef", "subjectRef", "purpose", "receiptId", "receiptHash", "revokedBy", "reason", "revokedAt", "prevHash", "label", "legalEquivalence", "revocationHash"]);
export function verifyRevocation(rec: RevocationRecord): { ok: boolean; scope: "INTEGRITY_ONLY" } {
  try {
    if (!rec || Object.keys(rec).some((k) => !REV_KEYS.has(k))) return { ok: false, scope: "INTEGRITY_ONLY" };
    if (rec.schema !== REVOCATION_SCHEMA || rec.label !== REVOCATION_LABEL || rec.legalEquivalence !== LEGAL_EQUIVALENCE) return { ok: false, scope: "INTEGRITY_ONLY" };
    opaqueId(rec.revocationId); opaqueId(rec.tenantRef); opaqueId(rec.subjectRef); purposeKey(rec.purpose); opaqueId(rec.receiptId); hashHex(rec.receiptHash);
    party(rec.revokedBy, ["SUBJECT", "GUARDIAN", "STAFF"]); parseIso(rec.revokedAt); hashHex(rec.revocationHash);
    if (!(REVOCATION_REASONS as readonly string[]).includes(rec.reason)) return { ok: false, scope: "INTEGRITY_ONLY" };
    if (rec.prevHash !== undefined) hashHex(rec.prevHash);
    const { revocationHash, ...body } = rec;
    return { ok: hashRecord(HASH_DOMAIN.revocation, body) === revocationHash, scope: "INTEGRITY_ONLY" };
  } catch (e) { if (e instanceof SignatureError) return { ok: false, scope: "INTEGRITY_ONLY" }; throw e; }
}

export interface ConsentKey { tenantRef: string; subjectRef: string; purpose: string }
export type ConsentStatus = "NONE" | "ACTIVE" | "REVOKED" | "EXPIRED";
export interface ConsentState { status: ConsentStatus; receiptId?: string; receiptHash?: string; documentVersion?: string; scopes?: string[]; since?: string; reason?: RevocationReason }
export type LedgerEntry = ConsentReceipt | RevocationRecord;

const keyOf = (k: ConsentKey) => `${k.tenantRef}|${k.subjectRef}|${k.purpose}`;
const isReceipt = (e: LedgerEntry): e is ConsentReceipt => e.schema === RECEIPT_SCHEMA; // NOT `receiptHash in e`: a revocation carries the hash of the receipt it withdraws
const hashOfEntry = (e: LedgerEntry) => (isReceipt(e) ? e.receiptHash : e.revocationHash);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/**
 * In-memory, append-only reference ledger (the contract a backend table must honour; see the Clinic unification proposal). Entries per (tenant, subject, purpose)
 * form a hash chain: each entry names the hash of the one before it. There is no update and no delete. Reads return copies.
 */
/** Pure check over rows read back from storage: every hash recomputes and every chain link matches. Detects an edited, removed or reordered entry. Integrity only. */
export function verifyEntryChain(entries: readonly LedgerEntry[]): { ok: boolean; badIndex?: number } {
  const heads = new Map<string, string>();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const good = isReceipt(e) ? verifyReceipt(e).ok : verifyRevocation(e).ok;
    if (!good || e.prevHash !== heads.get(keyOf(e))) return { ok: false, badIndex: i };
    heads.set(keyOf(e), hashOfEntry(e));
  }
  return { ok: true };
}

export class ConsentLedger {
  readonly #entries: LedgerEntry[] = [];
  readonly #heads = new Map<string, string>();
  readonly #receipts = new Map<string, ConsentReceipt>();
  readonly #revoked = new Map<string, RevocationRecord>();
  readonly #ids = new Set<string>();

  append(entry: LedgerEntry): void {
    const receipt = isReceipt(entry);
    if (receipt ? !verifyReceipt(entry).ok : !verifyRevocation(entry).ok) return fail(receipt ? "RECEIPT_INVALID" : "REVOCATION_INVALID");
    const id = receipt ? `R:${entry.receiptId}` : `V:${entry.revocationId}`;
    if (this.#ids.has(id)) return fail("DUPLICATE_ENTRY");
    const key = keyOf(entry);
    if (entry.prevHash !== this.#heads.get(key)) return fail("CHAIN_BREAK");
    if (!receipt) {
      const target = this.#receipts.get(entry.receiptId);
      if (!target || target.receiptHash !== entry.receiptHash || keyOf(target) !== key) return fail("UNKNOWN_RECEIPT");
      if (this.#revoked.has(entry.receiptId)) return fail("ALREADY_REVOKED");
      if (parseIso(entry.revokedAt) < parseIso(target.recordedAt)) return fail("TIME_INVALID");
    }
    const copy = clone(entry);
    this.#entries.push(copy); this.#ids.add(id); this.#heads.set(key, hashOfEntry(copy));
    if (isReceipt(copy)) this.#receipts.set(copy.receiptId, copy); else this.#revoked.set(copy.receiptId, copy);
  }

  headHash(k: ConsentKey): string | undefined { return this.#heads.get(keyOf(k)); }
  entries(k?: ConsentKey): LedgerEntry[] { return clone(k ? this.#entries.filter((e) => keyOf(e) === keyOf(k)) : this.#entries); }

  stateOf(k: ConsentKey, nowMs: number): ConsentState {
    let latest: ConsentReceipt | undefined;
    for (const e of this.#entries) if (isReceipt(e) && keyOf(e) === keyOf(k)) latest = e;
    if (!latest) return { status: "NONE" };
    const base = { receiptId: latest.receiptId, receiptHash: latest.receiptHash, documentVersion: latest.document.version, scopes: [...latest.scopes] };
    const rev = this.#revoked.get(latest.receiptId);
    if (rev) return { status: "REVOKED", ...base, since: rev.revokedAt, reason: rev.reason };
    if (latest.expiresAt !== undefined && parseIso(latest.expiresAt) <= nowMs) return { status: "EXPIRED", ...base, since: latest.expiresAt };
    return { status: "ACTIVE", ...base, since: latest.recordedAt };
  }
  /** True only for an ACTIVE consent, and, when a scope is asked for, only if the receipt named it. Withdrawal is effective at once: there is no grace period. */
  allows(k: ConsentKey, nowMs: number, scope?: string): boolean {
    const s = this.stateOf(k, nowMs);
    return s.status === "ACTIVE" && (scope === undefined || (s.scopes ?? []).includes(scope));
  }

  /** Re-verifies every hash and every chain link of the entries held here. */
  verifyChain(): { ok: boolean; badIndex?: number } { return verifyEntryChain(this.#entries); }
  get size(): number { return this.#entries.length; }
}
