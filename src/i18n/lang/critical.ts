/** Tier T3 (clinical, consent, financial, legal, safety) copy of Kiorly for Business, from `critical-keys.json` of programme KIORLY_I18N_FR_ES (surface `business-mobile`
 *  plus the universal token classes). The French and Spanish text is written and marked NEEDS_NATIVE_REVIEW, but it is NOT served: a held key falls through the
 *  contract fallback chain (fr, es -> en -> ar), so staff read approved wording, never a machine draft of a price, consent, result or prescription sentence.
 *  Removing a key from the held set needs the domain owner (clinical lead, finance, counsel). */
export const CRITICAL_MODULES: readonly string[] = ["clinic-erx", "clinic-credit", "clinic-settlement", "desk-pay"];
/** Top-level key namespaces that are T3 as a whole (business-mobile: `pharmacy`). */
export const CRITICAL_NAMESPACES: readonly string[] = ["pharmacy"];

export const CRITICAL_TOKENS: Readonly<Record<"consent" | "financial" | "clinical" | "legal", readonly string[]>> = {
  consent: ["consent", "guardian", "majority", "privacy", "terms", "gdpr", "erasure", "deletion", "withdraw"],
  financial: ["price", "pricing", "invoice", "refund", "billing", "payment", "pay", "receipt", "deposit", "fee", "charge", "balance", "statement", "settlement", "commission", "tax", "vat", "credit", "topup", "subscription", "quote", "amountdue"],
  clinical: ["diagnosis", "prescription", "rx", "erx", "dose", "dosage", "allergy", "emergency", "discharge", "finding", "findings", "laterality", "medication", "dispense", "specimen", "referral", "abnormal", "vitals", "result", "results", "critical"],
  legal: ["legal", "liability", "disclaimer", "licence", "license", "compliance"],
};
const TOKENS = new Set(Object.values(CRITICAL_TOKENS).flat());

/** Words of one path segment: the whole lower-cased segment plus its camelCase / snake parts, each also without a plural s. */
function words(seg: string): string[] {
  const parts = seg.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_-]+/).filter(Boolean).map((w) => w.toLowerCase());
  const all = [seg.toLowerCase(), ...parts];
  return all.flatMap((w) => (w.length > 3 && w.endsWith("s") ? [w, w.slice(0, -1)] : [w]));
}
/** Plural suffixes (`_one`, `_many`...) never change the class of a key. */
const stripPlural = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, "");

/** `module` is the catalogue file the key came from (`clinic-erx`, `base`, ...). */
export function isCriticalKey(key: string, module?: string): boolean {
  if (module && CRITICAL_MODULES.includes(module)) return true;
  const segs = stripPlural(key).split(".");
  if (CRITICAL_NAMESPACES.includes(segs[0] ?? "")) return true;
  return segs.some((s) => words(s).some((w) => TOKENS.has(w)));
}

export type Tree = { [k: string]: string | Tree };

/** Splits a catalogue into what may be served and the keys held for native review. Pure; used at start-up and by the coverage test. */
export function splitHeld(tree: Tree, module?: string, prefix = ""): { served: Tree; held: string[] } {
  const served: Tree = {};
  const held: string[] = [];
  for (const [k, v] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") { if (isCriticalKey(path, module)) held.push(path); else served[k] = v; continue; }
    const sub = splitHeld(v, module, path);
    held.push(...sub.held);
    if (Object.keys(sub.served).length) served[k] = sub.served;
  }
  return { served, held };
}

/** Review status that travels with each language (contract `ReviewStatus`). */
export const REVIEW_STATUS = { fr: { served: "MACHINE_DRAFT", held: "NEEDS_NATIVE_REVIEW" }, es: { served: "MACHINE_DRAFT", held: "NEEDS_NATIVE_REVIEW" } } as const;
