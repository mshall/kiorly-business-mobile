import type { Bootstrap } from "@/api/types";
import { ApiError } from "@/api/errors";
import { formatDuration, formatMoney } from "@/lib/format";

/** Pure helpers for the Pharmacy module (unit-tested in src/__tests__/pharmacy-lib.test.ts). */
export interface Lot { id: string; lotNumber: string; expiryDate: string; status?: string; qtyOnHand: number; qtyReserved?: number; expired?: boolean; daysToExpiry?: number; scannedLotMatch?: boolean }
export interface ExpiryItem { lotId: string; daysToExpiry: number; qtyOnHand: number }

export const hasScreen = (b: Bootstrap | undefined, key: string, screen: string) => !!b?.modules.find((m) => m.key === key)?.screens.includes(screen);

/** Money strings come from the API ("42.50"); formatted as EGP with piasters (a pharmacy price or a till variance of 0.50 must not round to a whole pound). */
export const money = (v: string | number | null | undefined, lang: string) => (v == null || v === "" ? "-" : formatMoney(Number(v), lang, 2));

/** First-expiring-first-out order (expired lots first, they must be quarantined). */
export const fefo = <T extends { expiryDate: string }>(lots: T[]) => [...lots].sort((a, b) => +new Date(a.expiryDate) - +new Date(b.expiryDate));

export type ExpiryBucket = "expired" | "d30" | "d60" | "d90" | "later";
export const bucketOf = (days: number): ExpiryBucket => (days < 0 ? "expired" : days <= 30 ? "d30" : days <= 60 ? "d60" : days <= 90 ? "d90" : "later");
export function bucketExpiry(items: ExpiryItem[]): Record<ExpiryBucket, { lots: number; units: number }> {
  const out = { expired: { lots: 0, units: 0 }, d30: { lots: 0, units: 0 }, d60: { lots: 0, units: 0 }, d90: { lots: 0, units: 0 }, later: { lots: 0, units: 0 } };
  for (const i of items) { const b = out[bucketOf(i.daysToExpiry)]; b.lots++; b.units += i.qtyOnHand; }
  return out;
}
export const expiryTone = (days: number): "danger" | "warning" | "ocean" | "success" => (days < 0 ? "danger" : days <= 30 ? "warning" : days <= 90 ? "ocean" : "success");

/** Parses a GS1 element string, either human form "(01)0123...(17)261231(10)LOT" or raw FNC1-less "01...17...10...". Falls back to the plain code. */
export function parseGs1(raw: string): { gtin?: string; expiry?: string; lot?: string; plain: string } {
  const s = raw.trim();
  const out: { gtin?: string; expiry?: string; lot?: string; plain: string } = { plain: s };
  const human = [...s.matchAll(/\((\d{2})\)([^(]+)/g)];
  const take = (ai: string, v: string) => {
    if (ai === "01") out.gtin = v.slice(0, 14);
    else if (ai === "17") { const m = /^(\d{2})(\d{2})(\d{2})$/.exec(v.slice(0, 6)); if (m) out.expiry = `20${m[1]}-${m[2]}-${m[3] === "00" ? "28" : m[3]}`; }
    else if (ai === "10") out.lot = v;
  };
  if (human.length) { for (const m of human) take(m[1], m[2]); return out; }
  const m = /^01(\d{14})(?:17(\d{6}))?(?:10(.+))?$/.exec(s);
  if (m) { take("01", m[1]); if (m[2]) take("17", m[2]); if (m[3]) take("10", m[3]); }
  return out;
}

export interface PoLine { id: string; drugId: string; qtyOrdered: number; qtyReceived: number; unitCost?: string }
export interface Po { id: string; poNumber: string; status: string; lines: PoLine[]; supplierId?: string; branchId?: string; supplier?: { name?: string } | null }
export const matchPoLine = (po: Pick<Po, "lines">, drugId: string | undefined) => (drugId ? po.lines.find((l) => l.drugId === drugId) ?? null : null);
export const lineRemaining = (l: PoLine, scanned = 0) => Math.max(0, l.qtyOrdered - l.qtyReceived - scanned);
export function poProgress(po: Pick<Po, "lines">, scanned: Record<string, number> = {}) {
  const ordered = po.lines.reduce((n, l) => n + l.qtyOrdered, 0);
  const done = po.lines.reduce((n, l) => n + Math.min(l.qtyOrdered, l.qtyReceived + (scanned[l.id] ?? 0)), 0);
  return { ordered, done, pct: ordered ? Math.round((done / ordered) * 100) : 0 };
}
export const isOpenPo = (s: string) => s === "SENT" || s === "PARTIALLY_RECEIVED" || s === "DRAFT";

export interface SafetyCheck { id: string; kind: string; outcome: "PASS" | "WARN" | "BLOCK" | "OVERRIDDEN_BY_PHARMACIST"; detail?: string; overridable?: boolean }
export function summarizeChecks(checks: SafetyCheck[]) {
  const block = checks.filter((c) => c.outcome === "BLOCK");
  const warn = checks.filter((c) => c.outcome === "WARN");
  return {
    block: block.length, warn: warn.length, pass: checks.filter((c) => c.outcome === "PASS").length, overridden: checks.filter((c) => c.outcome === "OVERRIDDEN_BY_PHARMACIST").length,
    /** Checks that must be overridden (or the draft cancelled) before sign-off. */
    open: [...block, ...warn], locked: block.filter((c) => c.overridable === false),
    // A WARN the server marks non-overridable (e.g. "prescriber has no Kiorly-verified badge") is informational: the API signs off with it, and nobody can clear it,
    // so it must not gate sign-off (it used to leave the pharmacist stuck on every Rx from an unverified prescriber).
    canSignOff: block.length === 0 && warn.every((c) => c.overridable === false),
  };
}
export const canOverride = (c: SafetyCheck, allowed: boolean) => allowed && c.overridable !== false && (c.outcome === "WARN" || c.outcome === "BLOCK");
export const validReason = (r: string) => r.trim().length >= 5;

/**
 * What the Rx detail screen offers for a prescription status and role. The queue holds RECEIVED / VALIDATING prescriptions; validating moves one to
 * VALIDATED (it then leaves the queue but must still be dispensable from this screen, or the flow dead-ends). Validate / reject need `rx.validate`;
 * the dispensing sign-off needs the licensed-signer screen (`rx.override`). Roles without either (cashier, assistant) get a read-only screen.
 */
export function rxActions(status: string | undefined, role: { canValidate: boolean; canSign: boolean }, erxState?: string | null) {
  // eRx: a prescription the prescriber cancelled or replaced offers nothing (the API refuses it too: RX_CANCELLED / RX_SUPERSEDED)
  if (erxState === "CANCELLED" || erxState === "SUPERSEDED") return { validate: false, reject: false, dispense: false, footer: false, needsValidation: false };
  const needsValidation = status === "RECEIVED" || status === "VALIDATING";
  const dispensable = status === "VALIDATED" || status === "PARTIALLY_DISPENSED";
  const validate = needsValidation && role.canValidate;
  const dispense = (needsValidation && role.canValidate && role.canSign) || (dispensable && role.canSign);
  return { validate, reject: validate, dispense, footer: validate || dispense, needsValidation };
}

export interface CountLine { id?: string; lotId: string; qtyExpected: number; qtyCounted: number | null }
export const setCounted = <T extends CountLine>(lines: T[], lotId: string, delta: number, abs = false): T[] =>
  lines.map((l) => (l.lotId === lotId ? { ...l, qtyCounted: Math.max(0, abs ? delta : (l.qtyCounted ?? 0) + delta) } : l));
export const variance = (l: CountLine) => (l.qtyCounted == null ? 0 : l.qtyCounted - l.qtyExpected);
export function countStats(lines: CountLine[]) {
  const counted = lines.filter((l) => l.qtyCounted != null);
  const off = counted.filter((l) => variance(l) !== 0);
  return { total: lines.length, counted: counted.length, variances: off.length, netUnits: counted.reduce((n, l) => n + variance(l), 0), pct: lines.length ? Math.round((counted.length / lines.length) * 100) : 0 };
}

/** Minutes until SLA (negative = overdue). */
export const slaMinutes = (due: string | null | undefined, now = Date.now()) => (due ? Math.round((+new Date(due) - now) / 60000) : null);
/** Same compact format as lab countdowns; pass the UI language for Arabic-Indic digits. (Existing short form kept: hours only from 2h, no minutes.) */
export const slaLabel = (m: number | null, lang = "en") => (m == null ? "" : m >= 120 && m < 1440 ? formatDuration(Math.floor(m / 60) * 60, lang) : formatDuration(m, lang));
export const slaTone = (m: number | null): "danger" | "warning" | "success" | "muted" => (m == null ? "muted" : m < 0 ? "danger" : m < 15 ? "warning" : "success");

/** 403 with a role/permission cause vs. the plan entitlement. */
export const isRoleDenied = (e: unknown) => e instanceof ApiError && e.status === 403 && !e.isFeatureDisabled;
export const errText = (e: unknown, t: (k: string) => string) => {
  if (isRoleDenied(e)) return t("common.notAllowed");
  if (e instanceof ApiError && e.isNetwork) return t("pharmacy.offlineOnly");
  if (e instanceof ApiError && e.code === "WITNESS_MUST_DIFFER") return t("pharmacy.controlled.mustDiffer");
  // Pharmacy API dispensing codes (2 Dec 2026 closure): a localised sentence instead of the API's English message
  if (e instanceof ApiError && e.code && (PH_ERR_CODES as readonly string[]).includes(e.code)) return t(`pharmacy.err.${e.code}`);
  return (e as Error)?.message || t("common.failed");
};
export const PH_ERR_CODES = ["PATIENT_MISMATCH", "RX_EXPIRED", "CONTROLLED_NOT_PERMITTED", "PARTIAL_REASON_REQUIRED", "PARTIAL_NOT_PERMITTED", "EXCEEDS_PRESCRIBED", "RX_CANCELLED", "RX_SUPERSEDED", "UPLOAD_QUARANTINED"] as const;
/** The quantity still to dispense on a prescription line (a partly dispensed line must not ask for the full quantity again: the API answers EXCEEDS_PRESCRIBED). */
export const remainingQty = (l: { quantity?: number; qtyDispensed?: number }) => Math.max((l.quantity ?? 1) - (l.qtyDispensed ?? 0), 0);
export const drugName = (d: { brandName?: string; brandNameAr?: string | null; name?: string } | null | undefined, ar: boolean) => (ar ? d?.brandNameAr || d?.brandName : d?.brandName) ?? d?.name ?? "";

export const countDrugsKey = (id: string) => `kw-ph-count-${id}`;
/** KUXF-05b POLICY-02: count lines are compare-and-set on the counted value the counter saw (`baseQtyCounted`, null = uncounted), never last-write-wins. */
export const countResourceKey = (id: string) => `pharmacy.count:${id}`;
export const countBaseMap = (lines: CountLine[]): Record<string, number | null> => Object.fromEntries(lines.map((l) => [l.lotId, l.qtyCounted ?? null]));
export const countWriteLines = (lines: CountLine[], dirty: ReadonlySet<string>, bases: Record<string, number | null>) =>
  lines.filter((l) => dirty.has(l.lotId) && l.qtyCounted != null).map((l) => ({ lotId: l.lotId, qtyCounted: l.qtyCounted as number, baseQtyCounted: bases[l.lotId] ?? null }));
/** Counted values this device already queued for a count and not yet applied, oldest to newest: the base of the next save so it never conflicts with its own earlier queued write. */
export const pendingCountValues = (ops: ReadonlyArray<{ status: string; resourceKey?: string; body?: unknown }>, key: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const o of ops) if (o.resourceKey === key && o.status === "pending") for (const l of (o.body as { lines?: Array<{ lotId: string; qtyCounted: number }> } | undefined)?.lines ?? []) out[l.lotId] = l.qtyCounted;
  return out;
};
export interface CountConflict { lotId: string; base: number | null; current: number | null; mine: number }
/** The server answered 409 STOCK_COUNT_CONFLICT: the same body with the base of each conflicting lot moved to the value the server holds now. Only a person's "keep my count" uses it. */
export const rebaseCountBody = (body: unknown, state: unknown): { lines: Array<{ lotId: string; qtyCounted: number; baseQtyCounted: number | null }> } => {
  const cur = new Map(((state as { conflicts?: CountConflict[] } | null)?.conflicts ?? []).map((c) => [c.lotId, c.current]));
  const ls = ((body as { lines?: Array<{ lotId: string; qtyCounted: number; baseQtyCounted?: number | null }> } | null)?.lines ?? []);
  return { lines: ls.map((l) => ({ lotId: l.lotId, qtyCounted: l.qtyCounted, baseQtyCounted: cur.has(l.lotId) ? (cur.get(l.lotId) ?? null) : (l.baseQtyCounted ?? null) })) };
};


/** eRx P1: a line whose quantity the prescriber did not state (placeholder 1 from the Clinic) must be confirmed by a pharmacist before the Rx can be validated or drafted (the API enforces it). */
export interface QtyLine { quantity?: number; quantitySource?: string | null; quantityConfirmedAt?: string | null; qtyDispensed?: number }
export const needsQuantityConfirm = (l: QtyLine): boolean => l.quantitySource === "UNSPECIFIED" && !l.quantityConfirmedAt;
export const anyQuantityUnconfirmed = (lines: QtyLine[] | undefined): boolean => (lines ?? []).some(needsQuantityConfirm);
const WESTERN: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };
/** Whole number >= 1 and >= what was already dispensed; Arabic-Indic digits are accepted. null = not acceptable. */
export function parseConfirmQuantity(text: string, alreadyDispensed = 0): number | null {
  const s = text.trim().replace(/[٠-٩۰-۹]/g, (c) => WESTERN[c] ?? c);
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 100000 && n >= alreadyDispensed ? n : null;
}

/** eRx needs-review indicator (same data as the pharmacy web Needs review queue): what to show on the Rx detail screen. */
const REVIEW_REASONS = ["ERX_CANCELLED_AFTER_DISPENSE", "ERX_SUPERSEDED_AFTER_DISPENSE", "ERX_CANCELLED_AFTER_TRANSFER", "ERX_SUPERSEDED_AFTER_TRANSFER", "ERX_OPEN_DISPENSING_BLOCKED"];
const ISSUER_REASONS = ["ISSUED_IN_ERROR", "CLINICAL_CHANGE", "PATIENT_REQUEST", "SAFETY", "OTHER", "AMENDED"];
export interface ReviewRx { erxState?: string | null; needsReview?: boolean; reviewReason?: string | null; erxReasonCode?: string | null; reviewResolvedAt?: string | null }
export interface ReviewIndicator { show: boolean; withdrawn: "CANCELLED" | "SUPERSEDED" | null; open: boolean; resolved: boolean; reasonKey: string | null; issuerKey: string | null }
export function reviewIndicator(rx: ReviewRx | null | undefined): ReviewIndicator {
  const withdrawn = rx?.erxState === "CANCELLED" || rx?.erxState === "SUPERSEDED" ? rx.erxState : null;
  const open = !!rx?.needsReview;
  const resolved = !open && !!rx?.reviewResolvedAt;
  const reasonKey = open ? `pharmacy.rx.review.reason.${REVIEW_REASONS.includes(rx?.reviewReason ?? "") ? rx!.reviewReason : "UNKNOWN"}` : null;
  const code = rx?.erxReasonCode;
  const issuerKey = withdrawn && code ? `pharmacy.rx.review.issuer.${ISSUER_REASONS.includes(code) ? code : "UNKNOWN"}` : null;
  return { show: !!withdrawn || open, withdrawn, open, resolved, reasonKey, issuerKey };
}
