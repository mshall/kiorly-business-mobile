import { sha256Hex } from "../hash";

const KEY = /^[A-Za-z0-9_.:/-]{1,120}$/;
export const DOCUMENT_REF = /^[A-Za-z0-9_.:-]{1,64}$/;

export const isValidIdempotencyKey = (key: string): boolean => KEY.test(key);
export const isValidDocumentRef = (ref: string): boolean => DOCUMENT_REF.test(ref);

/** Job id from the caller's idempotency key: the same key always gives the same id, on every platform. */
export function deriveJobId(idempotencyKey: string): string {
  return `pj_${sha256Hex(`kiorly-printing/v1|${idempotencyKey}`).slice(0, 32)}`;
}

/**
 * A key for the usual case: one document, one template, one paper, one locale, copy number N. Retrying the same copy reuses the key; asking for another
 * copy changes `copy`. Every part must itself be an opaque id (no names).
 */
export function suggestIdempotencyKey(p: { documentRef: string; templateId: string; paper: string; locale: string; copy?: number }): string {
  return `print:${p.documentRef}:${p.templateId}:${p.paper}:${p.locale}:${p.copy ?? 1}`;
}
