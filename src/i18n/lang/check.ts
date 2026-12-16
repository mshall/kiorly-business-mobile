/** Catalogue checks for French and Spanish (programme KIORLY_I18N_FR_ES, W2-BM-1). Pure, no imports, so jest and `node` (type stripping) both run it.
 *  Mirrors the contract coverage rules (`@kiorly/contracts/i18n` buildCoverageRows): missing, empty, same-as-source, placeholder parity, plural completeness. */
export type Tree = { [k: string]: string | Tree };
export type TargetLang = "fr" | "es";
export interface Issue { severity: "error" | "warning"; rule: string; key: string; message: string }

export const flatten = (t: unknown, prefix = "", out: Record<string, string> = {}): Record<string, string> => {
  if (t && typeof t === "object") for (const [k, v] of Object.entries(t as Record<string, unknown>)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[p] = v; else flatten(v, p, out);
  }
  return out;
};

const PLURAL = /_(zero|one|two|few|many|other)$/;
export const PLURAL_FORMS: Record<TargetLang, readonly string[]> = { fr: ["one", "many", "other"], es: ["one", "many", "other"] };
const stripPlural = (k: string) => k.replace(PLURAL, "");

/** Brand, standards and unit tokens that stay as written in every language (glossary `doNotTranslate`). */
export const DO_NOT_TRANSLATE = ["Kiorly for Business", "Kiorly Migration Hub", "Kiorly Passport", "Kiorly Pay", "Kiorly Clinic", "Kiorly Nurse", "Kiorly Pharmacy", "Kiorly Lab", "Kiorly Radiology", "Kiorly Dental", "Kiorly", "Health Twin", "WhatsApp", "Apple", "Google", "Android", "iOS", "Expo", "Meta", "FHIR", "HL7", "DICOM", "LOINC", "ICD-10", "UCUM", "PDF", "QR", "OTP", "SMS", "PACS", "RIS", "CT", "MRI", "US", "XR", "CR", "DX", "MG", "NM", "PT", "EGP", "mg", "ml", "mmol/L", "kg", "cm", "123"];

/** Short words that are the same word in English and in French or Spanish. Only an exact whole-string match is waived. */
export const SAME_OK: Record<TargetLang, readonly string[]> = {
  fr: ["total", "notes", "date", "type", "message", "description", "ok", "no", "photo", "version", "important", "section", "action", "actions", "transfert", "document", "documents", "conditions", "contact", "mobile", "durée", "point", "pause", "poster", "radio", "format", "stock", "scanner", "club", "plan", "standard", "premium", "pro", "options", "mode", "service", "article", "articles", "chat", "e-mail", "email", "image", "images", "ticket", "test", "rapport", "statut", "avis", "cache", "web", "local", "global", "central", "optionnel"],
  es: ["total", "notas", "nota", "no", "ok", "formato", "plan", "foto", "fotos", "mensaje", "mensajes", "color", "dental", "radiología", "hospital", "clínica", "no", "final", "digital", "central", "local", "global", "premium", "pro", "estándar", "normal", "oral", "visual", "manual", "social", "general", "ayuda", "actual", "stock", "scanner", "web", "chat", "test", "video", "vídeo", "acción", "acciones", "versión", "descripción", "información", "paciente", "pacientes", "doctor", "doctores", "club", "tipo", "nivel", "sensible", "opcional", "adulto", "pediátrico", "ver", "sí"],
};

const ENGLISH_ONLY = new Set(["the", "your", "you", "with", "this", "that", "these", "those", "are", "was", "were", "has", "have", "from", "will", "can", "could", "must", "please", "not", "been", "into", "when", "where", "which", "there", "their", "they", "about", "before", "after", "once", "until", "only", "any", "all", "its", "because"]);
const SPANISH_FRENCH_OVERLAP = new Set<string>(); // none of the words above is a French or Spanish word

const tokensOf = (s: string): string[] => s.match(/\{\{[^}]+\}\}|\{[A-Za-z_][\w.]*\}|%(\d+\$)?[sdfi]/g) ?? [];
const tagsOf = (s: string): string[] => s.match(/<\/?[A-Za-z][^>]*>/g) ?? [];
const sorted = (a: string[]) => [...a].sort().join("|");
const stripMarkup = (s: string) => s.replace(/https?:\/\/\S+/g, " ").replace(/\{\{[^}]*\}\}|\{[^}]*\}|%(\d+\$)?[sdfi]|<[^>]+>/g, " ");
const hasLetters = (s: string) => /\p{L}/u.test(s);

/** What is left of a string after removing placeholders, markup and do-not-translate tokens. Empty means there is nothing to translate. */
export function translatable(s: string): string {
  let r = stripMarkup(s);
  for (const t of DO_NOT_TRANSLATE) r = r.split(t).join(" ");
  return r.replace(/[^\p{L}]+/gu, " ").trim();
}

/** Compares a target catalogue with its English source. `src` and `tgt` are nested trees. */
export function checkCatalogue(src: unknown, tgt: unknown, lang: TargetLang): Issue[] {
  const issues: Issue[] = [];
  const add = (severity: Issue["severity"], rule: string, key: string, message: string) => issues.push({ severity, rule, key, message });
  const s = flatten(src), t = flatten(tgt);
  const srcBase = new Map<string, string[]>(); // base key -> source keys
  for (const k of Object.keys(s)) { const b = stripPlural(k); srcBase.set(b, [...(srcBase.get(b) ?? []), k]); }
  const tgtBase = new Map<string, string[]>();
  for (const k of Object.keys(t)) { const b = stripPlural(k); tgtBase.set(b, [...(tgtBase.get(b) ?? []), k]); }
  const srcIsGroup = (b: string) => (srcBase.get(b) ?? []).some((k) => PLURAL.test(k));

  for (const [base, keys] of srcBase) {
    const got = tgtBase.get(base) ?? [];
    if (got.length === 0) { add("error", "missing", base, "key is missing"); continue; }
    const groupInTarget = got.some((k) => PLURAL.test(k));
    const countText = keys.some((k) => /\{\{count\}\}/.test(s[k] ?? ""));
    if (srcIsGroup(base)) {
      if (!groupInTarget) { add("error", "plural-incomplete", base, `needs ${PLURAL_FORMS[lang].map((f) => `_${f}`).join(", ")}`); continue; }
      if (got.includes(base) && !(base in s)) add("error", "plural-mixed", base, "source is a plural group: no plain key in the target");
      if (base in s && !got.includes(base)) add("error", "missing", base, "the source keeps a plain key next to its plural forms (fallback text)");
    } else if (groupInTarget && !countText) {
      add("error", "shape", base, "plural forms only for a key that carries {{count}}");
    }
    if (groupInTarget) {
      // i18next picks `_one` / `_many` / `_other` when `count` is passed; the plain key (source shape) stays as the fallback text
      for (const f of PLURAL_FORMS[lang]) if (!got.includes(`${base}_${f}`)) add("error", "plural-incomplete", base, `missing _${f}`);
      for (const k of got) { const f = k.slice(base.length + 1); if (PLURAL.test(k) && !PLURAL_FORMS[lang].includes(f)) add("error", "plural-extra", k, `${lang} has no _${f} category`); }
    }
  }
  for (const base of tgtBase.keys()) if (!srcBase.has(base)) add("error", "extra", base, "key is not in the English source");

  const srcFor = (k: string): string | undefined => s[k] ?? (s[`${stripPlural(k)}_other`] ?? s[`${stripPlural(k)}_one`] ?? s[stripPlural(k)]);
  for (const [k, v] of Object.entries(t)) {
    const source = srcFor(k);
    if (source === undefined) continue;
    if (v.trim() === "") { add("error", "empty", k, "blank"); continue; }
    if (/[\u0600-\u06FF]/.test(v) && k !== "me.arabic") add("error", "arabic-script", k, "contains Arabic script");
    const last = k.split(".").pop() ?? k;
    if (v === k || ((v === last || v === stripPlural(last)) && translatable(v) !== "" && v.length > 3)) add("error", "key-name", k, "text is the key name");
    // placeholders and markup
    const sTok = tokensOf(source), tTok = tokensOf(v);
    const isPluralForm = PLURAL.test(k);
    const optionalCount = isPluralForm; // a plural form may drop the count ("un seul") but never add or rename a variable
    const same = optionalCount ? tTok.every((x) => sTok.includes(x)) : sorted(sTok) === sorted(tTok);
    if (!same) add("error", "placeholders", k, `variables differ: source ${JSON.stringify(sTok)} vs ${JSON.stringify(tTok)}`);
    if (sorted(tagsOf(source)) !== sorted(tagsOf(v))) add("error", "markup", k, "markup tags differ");
    // untranslated
    const bare = translatable(source);
    if (hasLetters(bare)) {
      const norm = (x: string) => x.normalize("NFC").trim().toLowerCase();
      if (norm(v) === norm(source) && !SAME_OK[lang].includes(norm(source))) {
        // one real word spelled the same in both languages (Urgent, Version, Patients) is a cognate, not an untranslated string
        add(bare.split(/\s+/).length >= 2 ? "error" : "warning", "same-as-source", k, "identical to English");
      }
      else {
        const words = translatable(v).toLowerCase().split(/\s+/).filter(Boolean);
        const hits = new Set(words.filter((w) => ENGLISH_ONLY.has(w) && !SPANISH_FRENCH_OVERLAP.has(w)));
        if (hits.size >= 2 || (hits.size >= 1 && words.length <= 3)) add("error", "english-words", k, `English words left: ${[...hits].join(", ")}`);
      }
    }
    // digits carried over
    const dS = (stripMarkup(source).match(/\d+/g) ?? []).join(","), dT = (stripMarkup(v).match(/\d+/g) ?? []).join(",");
    if (dS !== dT && !isPluralForm) add("warning", "digits", k, `numbers differ: ${dS} vs ${dT}`);
    // language rules
    const plain = stripMarkup(v);
    if (lang === "es") {
      if ((plain.match(/\?/g) ?? []).length > (plain.match(/¿/g) ?? []).length) add("error", "es-inverted-?", k, "? without ¿");
      if ((plain.match(/!/g) ?? []).length > (plain.match(/¡/g) ?? []).length) add("error", "es-inverted-!", k, "! without ¡");
      for (const w of ["tú", "tu", "tus", "vos", "tienes", "puedes", "quieres", "necesitas", "ingrese", "ingresa", "introduzca", "móvil", "celular", "ordenador", "computadora", "boleta", "bookear"]) if (new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, "iu").test(plain)) add("error", "es-register", k, `avoid "${w}" (usted, neutral vocabulary)`);
    } else {
      if (/[\p{L}\p{N})\]»%][?!;]/u.test(plain.replace(/\d:\d/g, "00"))) add("error", "fr-space", k, "no-break space before ? ! ;");
      if (/[\p{L}\p{N})\]»][:]/u.test(plain.replace(/\d:\d/g, "00").replace(/\b[HhMmSs]{2}:[HhMmSs]{2}\b/g, "00").replace(/\b\w+:\/\//g, "")) ) add("error", "fr-space", k, "no-break space before :");
      if (/(?<![\p{L}\p{N}'’])(?:tu|toi|ton|ta|tes|peux|veux|courriel|booker)(?![\p{L}\p{N}])/iu.test(plain)) add("error", "fr-register", k, "use vous; avoid tu forms, courriel");
      if (/'/.test(plain)) add("error", "fr-apostrophe", k, "typographic apostrophe ’ expected");
      if (/\.\.\./.test(v)) add("error", "ellipsis", k, "use …");
    }
    if (/…|\.\.\./.test(v) === false && /\.\.\./.test(source)) { /* source ellipsis not carried: fine */ }
  }
  return issues;
}

export const errorsOf = (i: readonly Issue[]) => i.filter((x) => x.severity === "error");

/** Deterministic typography fixes applied to machine drafts before checking: typographic apostrophe, ellipsis, French spacing. Idempotent. */
export function normalizeText(v: string, lang: TargetLang): string {
  const protect: string[] = [];
  let r = v.replace(/https?:\/\/\S+|\{\{[^}]*\}\}|<[^>]+>/g, (m) => { protect.push(m); return `\u0000${protect.length - 1}\u0000`; });
  r = r.replace(/\.\.\./g, "…");
  if (lang === "fr") {
    r = r.replace(/(\p{L})'(?=\p{L})/gu, "$1’").replace(/'/g, "’");
    r = r.replace(/[ \u00A0\u202F]*([?!;])/g, "\u202F$1").replace(/(\d)\u202F([?!;])/g, "$1\u202F$2");
    r = r.replace(/(?<=[\p{L}\p{N})\]»%…])[ \u00A0\u202F]*:(?!\d)(?=\s|$)/gu, "\u00A0:").replace(/^\u202F/, "");
    r = r.replace(/(\d)[ \u00A0]%/g, "$1\u00A0%");
  }
  return r.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => protect[Number(i)] ?? "");
}
export function normalizeTree(t: unknown, lang: TargetLang): Tree {
  const out: Tree = {};
  for (const [k, v] of Object.entries(t as Record<string, unknown>)) out[k] = typeof v === "string" ? normalizeText(v, lang) : normalizeTree(v, lang);
  return out;
}
