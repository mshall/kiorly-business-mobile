// Arabic folding. The letter map is the one used by the patient-identity engine (`@kiorly/patient-identity` 0.6.0 `normalizeArabicName`), so a
// search key and an identity key never disagree about alef/hamza/ya/ta marbuta; it adds a few Persian/Urdu variants (marked EXTRA). Nothing here
// is language detection: a string is folded wherever it contains these characters.

/** Fold map. Oracle entries first (identity engine), then EXTRA entries. */
export const ARABIC_LETTER_MAP: Readonly<Record<string, string>> = Object.freeze({
  // oracle (patient-identity LETTER_MAP)
  "\u0623": "\u0627", // alef with hamza above -> alef
  "\u0625": "\u0627", // alef with hamza below -> alef
  "\u0622": "\u0627", // alef with madda -> alef
  "\u0671": "\u0627", // alef wasla -> alef
  "\u0649": "\u064A", // alef maqsura -> ya
  "\u06CC": "\u064A", // Persian ya -> ya
  "\u06D0": "\u064A", // e-ya -> ya
  "\u0629": "\u0647", // ta marbuta -> ha
  "\u06C1": "\u0647", // heh goal -> ha
  "\u06BE": "\u0647", // heh doachashmee -> ha
  "\u0624": "\u0648", // waw with hamza -> waw
  "\u0626": "\u064A", // ya with hamza -> ya
  "\u06A9": "\u0643", // Persian kaf -> kaf
  // EXTRA (not in the oracle)
  "\u06C0": "\u0647", // heh with yeh above -> ha
  "\u06C3": "\u0647", // teh marbuta goal -> ha
  "\u06D2": "\u064A", // yeh barree -> ya
  "\u06D3": "\u064A", // yeh barree with hamza -> ya
});

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;
const FULLWIDTH_ZERO = 0xff10;

/** Arabic-Indic (U+0660-0669), Persian/Extended (U+06F0-06F9) and fullwidth (U+FF10-FF19) digits to ASCII. The thousands separator U+066C is dropped; everything else is untouched. */
export function toAsciiDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const c = ch.codePointAt(0)!;
    if (c >= ARABIC_INDIC_ZERO && c <= ARABIC_INDIC_ZERO + 9) out += String(c - ARABIC_INDIC_ZERO);
    else if (c >= EXTENDED_ARABIC_INDIC_ZERO && c <= EXTENDED_ARABIC_INDIC_ZERO + 9) out += String(c - EXTENDED_ARABIC_INDIC_ZERO);
    else if (c >= FULLWIDTH_ZERO && c <= FULLWIDTH_ZERO + 9) out += String(c - FULLWIDTH_ZERO);
    else if (c === 0x066c) continue;
    else out += ch;
  }
  return out;
}

/** Digits only (after folding digit scripts): for phone, MRN-number and barcode-number prefix keys. Never log the result. */
export function digitsOnly(input: string): string {
  return toAsciiDigits(input).replace(/\D+/g, "");
}

/** The Arabic letter fold only (no marks, case or digits): alef/hamza/ya/ta marbuta variants to their canonical letters. */
export function foldArabicLetters(input: string): string {
  let out = "";
  for (const ch of input) out += ARABIC_LETTER_MAP[ch] ?? ch;
  return out;
}

const AL = "\u0627\u0644";

/** Strips a leading definite article ("al") from a folded Arabic token when at least two letters remain. Opt-in; applied identically to query and candidates by the caller. */
export function stripArabicArticle(token: string): string {
  return token.length >= 4 && token.startsWith(AL) ? token.slice(2) : token;
}
