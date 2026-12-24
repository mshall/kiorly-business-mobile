// Character classes used by normalisation. Unicode property escapes (\p{L}) are used where the engine has them; an explicit-range fallback
// (Latin after folding, the Arabic blocks, Latin-1/Extended-A letters, Cyrillic, Greek, digits) covers engines without them. Both are
// exported so a test can prove they agree on the supported scripts (ar, en, fr, es); on-device Hermes behaviour is UNVERIFIED.

/** Arabic marks to delete: honorific marks (0610-061A), harakat and marks (064B-065F), superscript alef (0670), Quranic marks (06D6-06ED), tatweel (0640), extended marks (08D3-08FF). Superset of the patient-identity engine's MARKS_RE (064B-065F, 0670, 06D6-06ED, 0640). */
export const ARABIC_MARKS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08D3-\u08FF]/g;

/** Combining marks left after NFD of a Latin letter (accents, cedilla, tilde, diaeresis). */
export const LATIN_COMBINING_RE = /[\u0300-\u036F]/g;

/** Apostrophes and quote marks inside a word: deleted (identity-engine convention), so "O'Brien" and "OBrien" agree. */
export const APOSTROPHE_RE = /['\u2019\u2018\u02BC`\u00B4]/g;

const SEPARATOR_PROPS = "[^\\p{L}\\p{N}\\p{M}]+";
const SEPARATOR_RANGES = "[^0-9A-Za-z\\u00C0-\\u024F\\u0370-\\u03FF\\u0400-\\u04FF\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF]+";

const propsSupported = (() => {
  try { return new RegExp("\\p{L}", "u").test("a"); } catch { return false; }
})();

/** Everything that is not a letter, number or mark becomes a token separator. */
export const SEPARATOR_RE: RegExp = propsSupported ? new RegExp(SEPARATOR_PROPS, "gu") : new RegExp(SEPARATOR_RANGES, "g");
export const SEPARATOR_RE_FALLBACK: RegExp = new RegExp(SEPARATOR_RANGES, "g");
export const SEPARATOR_RE_PROPS: RegExp | null = propsSupported ? new RegExp(SEPARATOR_PROPS, "gu") : null;

/** Arabic-script letters (all Arabic blocks and presentation forms). */
export const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const ARABIC_THEN_LATIN_RE = /([\u0621-\u06D3\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])(?=[a-z])/g;
export const LATIN_THEN_ARABIC_RE = /([a-z])(?=[\u0621-\u06D3\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])/g;
