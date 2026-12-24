import { HASH_DOMAIN, contentHash, hashRecord } from "./canonical";
import { SignatureError, fail } from "./errors";
import { CONSENT_LOCALES, hashHex, isConsentLocale, isoTime, opaqueId, parseIso, party, purposeKey, scopeList, documentId, documentVersion, type ConsentLocale, type Party } from "./fields";
import { DEFAULT_INK_POLICY, strokeDigest, validateStrokes, type InkPolicy, type StrokeCapture } from "./strokes";

/**
 * Consent receipt (who, what, when, which version, which language, which exact text).
 *
 * HARD LIMITS, repeated in every consumer-facing place:
 *  - A receipt is a RECORDED ACKNOWLEDGEMENT. `legalEquivalence` is always `NOT_ASSESSED`. Nothing here is, or may be described as, legally binding,
 *    a legal signature or an electronic signature in a legal sense. That needs counsel (a human step) and, where it applies, a trust-service provider.
 *  - `receiptHash` proves integrity of the recorded fields and, with the text, of the content. It is not a signature, a MAC or a timestamp authority:
 *    anyone who can rewrite a stored receipt can also recompute its hash. Anchor receipts in an append-only store that only the backend writes.
 *  - No personal data beyond opaque identifiers. Stroke points never enter a receipt; only a digest and counts do.
 */
export const RECEIPT_SCHEMA = "kiorly.consent-receipt/1" as const;
export const RECEIPT_LABEL = "RECORDED_ACKNOWLEDGEMENT" as const;
export const LEGAL_EQUIVALENCE = "NOT_ASSESSED" as const;
export const CAPTURE_METHODS = ["TAP_ACKNOWLEDGE", "DRAWN_MARK"] as const;
export type CaptureMethod = (typeof CAPTURE_METHODS)[number];

export interface ConsentDocumentRef { documentId: string; version: string; locale: ConsentLocale; contentHash: string }
export interface InkEvidence { strokeDigest: string; strokeCount: number; pointCount: number; /** bounding box as fractions of the surface, 4 decimals */ bbox: { x: number; y: number; w: number; h: number } }

export interface ConsentReceiptBody {
  schema: typeof RECEIPT_SCHEMA;
  receiptId: string;
  tenantRef: string;
  subjectRef: string;
  signer: Party;
  capturedByRef?: string;
  witnessRef?: string;
  purpose: string;
  scopes: string[];
  document: ConsentDocumentRef;
  method: CaptureMethod;
  ink?: InkEvidence;
  /** the device clock when the person acted (UTC, ms precision); the backend adds its own received-at, this value is not trusted time */
  recordedAt: string;
  expiresAt?: string;
  prevHash?: string;
  label: typeof RECEIPT_LABEL;
  legalEquivalence: typeof LEGAL_EQUIVALENCE;
}
export interface ConsentReceipt extends ConsentReceiptBody { receiptHash: string }

export interface BuildReceiptInput {
  receiptId: string; tenantRef: string; subjectRef: string;
  signer: Party; capturedByRef?: string; witnessRef?: string;
  purpose: string; scopes?: readonly string[];
  document: { documentId: string; version: string; locale: ConsentLocale; text: string };
  method: CaptureMethod;
  /** required for DRAWN_MARK, forbidden for TAP_ACKNOWLEDGE */ strokes?: StrokeCapture; inkPolicy?: Readonly<InkPolicy>;
  recordedAtMs: number; expiresAtMs?: number;
  /** head hash of the same (tenant, subject, purpose) chain in the ledger; omit for the first entry */ prevHash?: string;
}

export function buildReceipt(input: BuildReceiptInput): ConsentReceipt {
  const policy = input.inkPolicy ?? DEFAULT_INK_POLICY;
  if (!isConsentLocale(input.document?.locale)) return fail("LOCALE_UNSUPPORTED");
  const subjectRef = opaqueId(input.subjectRef);
  const signer = party(input.signer, ["SUBJECT", "GUARDIAN"]);
  if (signer.role === "SUBJECT" && signer.ref !== subjectRef) return fail("FIELD_INVALID");
  if (signer.role === "GUARDIAN" && signer.ref === subjectRef) return fail("FIELD_INVALID");
  if (!(CAPTURE_METHODS as readonly string[]).includes(input.method)) return fail("FIELD_INVALID");
  let ink: InkEvidence | undefined;
  if (input.method === "DRAWN_MARK") {
    if (!input.strokes) return fail("INK_REQUIRED");
    const v = validateStrokes(input.strokes, policy);
    if (!v.ok || !v.metrics.bbox) return fail("INK_INVALID");
    const { width, height } = input.strokes.surface;
    const b = v.metrics.bbox;
    const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
    ink = {
      strokeDigest: strokeDigest(input.strokes, policy), strokeCount: v.metrics.strokeCount, pointCount: v.metrics.pointCount,
      bbox: { x: r4(Math.max(0, b.minX) / width), y: r4(Math.max(0, b.minY) / height), w: r4(Math.min(width, b.maxX - b.minX) / width), h: r4(Math.min(height, b.maxY - b.minY) / height) },
    };
  } else if (input.strokes) return fail("INK_NOT_ALLOWED");
  const recordedAt = isoTime(input.recordedAtMs);
  const expiresAt = input.expiresAtMs === undefined ? undefined : isoTime(input.expiresAtMs);
  if (input.expiresAtMs !== undefined && input.expiresAtMs <= input.recordedAtMs) return fail("TIME_INVALID");
  const body: ConsentReceiptBody = {
    schema: RECEIPT_SCHEMA,
    receiptId: opaqueId(input.receiptId), tenantRef: opaqueId(input.tenantRef), subjectRef, signer,
    ...(input.capturedByRef !== undefined ? { capturedByRef: opaqueId(input.capturedByRef) } : {}),
    ...(input.witnessRef !== undefined ? { witnessRef: opaqueId(input.witnessRef) } : {}),
    purpose: purposeKey(input.purpose), scopes: scopeList(input.scopes),
    document: { documentId: documentId(input.document.documentId), version: documentVersion(input.document.version), locale: input.document.locale, contentHash: contentHash(input.document.text) },
    method: input.method, ...(ink ? { ink } : {}), recordedAt, ...(expiresAt ? { expiresAt } : {}),
    ...(input.prevHash !== undefined ? { prevHash: hashHex(input.prevHash) } : {}),
    label: RECEIPT_LABEL, legalEquivalence: LEGAL_EQUIVALENCE,
  };
  return { ...body, receiptHash: hashRecord(HASH_DOMAIN.receipt, body) };
}

export type IntegrityScope = "INTEGRITY_ONLY";
export interface VerifyResult {
  ok: boolean;
  /** the result says nothing about identity, intent, time or legal effect */ scope: IntegrityScope;
  failures: Array<"SHAPE" | "RECEIPT_HASH" | "CONTENT_HASH">;
}

const ALLOWED_KEYS = new Set(["schema", "receiptId", "tenantRef", "subjectRef", "signer", "capturedByRef", "witnessRef", "purpose", "scopes", "document", "method", "ink", "recordedAt", "expiresAt", "prevHash", "label", "legalEquivalence", "receiptHash"]);

function shapeOk(r: ConsentReceipt): boolean {
  try {
    if (!r || typeof r !== "object" || Object.keys(r).some((k) => !ALLOWED_KEYS.has(k))) return false; // an unknown field is refused: it could carry free text
    if (r.schema !== RECEIPT_SCHEMA || r.label !== RECEIPT_LABEL || r.legalEquivalence !== LEGAL_EQUIVALENCE) return false;
    opaqueId(r.receiptId); opaqueId(r.tenantRef); opaqueId(r.subjectRef);
    const s = party(r.signer, ["SUBJECT", "GUARDIAN"]);
    if ((s.role === "SUBJECT") !== (s.ref === r.subjectRef)) return false;
    if (r.capturedByRef !== undefined) opaqueId(r.capturedByRef);
    if (r.witnessRef !== undefined) opaqueId(r.witnessRef);
    purposeKey(r.purpose);
    if (JSON.stringify(scopeList(r.scopes)) !== JSON.stringify(r.scopes)) return false;
    documentId(r.document.documentId); documentVersion(r.document.version); hashHex(r.document.contentHash);
    if (!isConsentLocale(r.document.locale) || Object.keys(r.document).length !== 4) return false;
    if (!(CAPTURE_METHODS as readonly string[]).includes(r.method)) return false;
    if ((r.method === "DRAWN_MARK") !== (r.ink !== undefined)) return false;
    if (r.ink) { hashHex(r.ink.strokeDigest); if (Object.keys(r.ink).length !== 4 || Object.keys(r.ink.bbox).length !== 4) return false; }
    const rec = parseIso(r.recordedAt);
    if (r.expiresAt !== undefined && parseIso(r.expiresAt) <= rec) return false;
    if (r.prevHash !== undefined) hashHex(r.prevHash);
    hashHex(r.receiptHash);
    return true;
  } catch (e) { if (e instanceof SignatureError) return false; throw e; }
}

/** Recomputes the receipt hash and, when the consent text is supplied, the content hash. INTEGRITY ONLY: a pass does not mean the person was who the receipt says, or that the act is legally effective. */
export function verifyReceipt(receipt: ConsentReceipt, opts: { documentText?: string } = {}): VerifyResult {
  const failures: VerifyResult["failures"] = [];
  if (!shapeOk(receipt)) return { ok: false, scope: "INTEGRITY_ONLY", failures: ["SHAPE"] };
  const { receiptHash, ...body } = receipt;
  if (hashRecord(HASH_DOMAIN.receipt, body) !== receiptHash) failures.push("RECEIPT_HASH");
  if (opts.documentText !== undefined) {
    let h: string | null = null;
    try { h = contentHash(opts.documentText); } catch (e) { if (!(e instanceof SignatureError)) throw e; }
    if (h !== receipt.document.contentHash) failures.push("CONTENT_HASH");
  }
  return { ok: failures.length === 0, scope: "INTEGRITY_ONLY", failures };
}
export const assertReceipt = (receipt: ConsentReceipt, opts: { documentText?: string } = {}): void => {
  const v = verifyReceipt(receipt, opts);
  if (!v.ok) fail(v.failures.includes("SHAPE") ? "RECEIPT_INVALID" : "RECEIPT_HASH_MISMATCH");
};
export { CONSENT_LOCALES };
