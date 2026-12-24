import { contentHash } from "./canonical";
import { fail } from "./errors";
import { CONSENT_LOCALES, documentId, documentVersion, isConsentLocale, type ConsentLocale } from "./fields";

/**
 * Consent TEXT catalogue, keyed by document id, version and locale (ar, en, fr, es). The wording is legal text owned by counsel: this package ships none.
 * Rules (same as the platform i18n rule for critical copy):
 *  - a missing locale is an error, never a silent fallback to another language or to machine output;
 *  - an entry is `DRAFT_NEEDS_HUMAN` until a human approves it; only `APPROVED` text may back a receipt where `allowDraft` is false (production);
 *  - the content hash is computed when the text is registered, so the receipt, the catalogue and the screen can be compared.
 */
export type TextStatus = "DRAFT_NEEDS_HUMAN" | "APPROVED";
export interface ConsentTextEntry { documentId: string; version: string; locale: ConsentLocale; text: string; status: TextStatus; contentHash: string }

export class ConsentTextCatalogue {
  readonly #entries = new Map<string, ConsentTextEntry>();
  register(e: { documentId: string; version: string; locale: ConsentLocale; text: string; status?: TextStatus }): ConsentTextEntry {
    if (!isConsentLocale(e.locale)) return fail("LOCALE_UNSUPPORTED");
    const entry: ConsentTextEntry = { documentId: documentId(e.documentId), version: documentVersion(e.version), locale: e.locale, text: e.text, status: e.status ?? "DRAFT_NEEDS_HUMAN", contentHash: contentHash(e.text) };
    const k = `${entry.documentId}@${entry.version}:${entry.locale}`;
    const prior = this.#entries.get(k);
    if (prior && prior.contentHash !== entry.contentHash) return fail("DUPLICATE_ENTRY"); // a published version is immutable: change the text, bump the version
    this.#entries.set(k, entry);
    return { ...entry };
  }
  resolve(documentIdIn: string, version: string, locale: ConsentLocale, opts: { allowDraft: boolean }): ConsentTextEntry {
    if (!isConsentLocale(locale)) return fail("LOCALE_UNSUPPORTED");
    const e = this.#entries.get(`${documentIdIn}@${version}:${locale}`);
    if (!e) return fail("CONSENT_TEXT_MISSING");
    if (e.status !== "APPROVED" && !opts.allowDraft) return fail("CONSENT_TEXT_NOT_APPROVED");
    return { ...e };
  }
  /** Locales that have text for this document version (a document is offered only in locales it has). */
  localesFor(documentIdIn: string, version: string): ConsentLocale[] { return CONSENT_LOCALES.filter((l) => this.#entries.has(`${documentIdIn}@${version}:${l}`)); }
}
