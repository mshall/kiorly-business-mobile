import { ARABIC_MARKS_RE, LATIN_COMBINING_RE, APOSTROPHE_RE, SEPARATOR_RE, ARABIC_THEN_LATIN_RE, LATIN_THEN_ARABIC_RE } from "./charclasses";
import { foldArabicLetters, toAsciiDigits, stripArabicArticle } from "./arabic";

/** Latin letters that NFD does not decompose (fr, es and common European names). */
const LATIN_EXTRA: Readonly<Record<string, string>> = Object.freeze({
  "\u00DF": "ss", "\u00E6": "ae", "\u0153": "oe", "\u00F8": "o", "\u0142": "l", "\u0111": "d", "\u00F0": "d", "\u00FE": "th", "\u0131": "i", "\u0127": "h",
});
const LATIN_EXTRA_RE = /[\u00DF\u00E6\u0153\u00F8\u0142\u0111\u00F0\u00FE\u0131\u0127]/g;

export interface NormalizeOptions {
  /** Split where Arabic letters meet Latin letters ("محمدAhmed" -> two tokens). Default true. */
  readonly splitScripts?: boolean;
  /** Remove a leading Arabic definite article from Arabic tokens (token length >= 4). Default false. */
  readonly stripArabicArticle?: boolean;
  /** Input is cut to this many UTF-16 units before work (bounds cost on pasted text). Default 256. */
  readonly maxInputLength?: number;
}

export const DEFAULT_MAX_INPUT_LENGTH = 256;

/**
 * Canonical search text: NFKC, Arabic marks and tatweel removed, Arabic letter variants folded, digit scripts to ASCII, Latin lower-cased with accents
 * removed (fr/es), apostrophes deleted, every other non letter/number/mark a single space, Arabic/Latin boundaries split. Idempotent. Pure.
 * The result of a person's text is personal data in memory only: never log it, send it as telemetry or persist it outside the owning product.
 */
export function normalizeText(input: string, options: NormalizeOptions = {}): string {
  if (!input) return "";
  const max = options.maxInputLength ?? DEFAULT_MAX_INPUT_LENGTH;
  let s = (input.length > max ? input.slice(0, max) : input).normalize("NFKC");
  s = s.replace(ARABIC_MARKS_RE, "");
  s = foldArabicLetters(s);
  s = toAsciiDigits(s);
  s = s.toLowerCase().normalize("NFD").replace(LATIN_COMBINING_RE, "").replace(LATIN_EXTRA_RE, (c) => LATIN_EXTRA[c] ?? c);
  s = s.replace(APOSTROPHE_RE, "");
  if (options.splitScripts !== false) s = s.replace(ARABIC_THEN_LATIN_RE, "$1 ").replace(LATIN_THEN_ARABIC_RE, "$1 ");
  s = s.replace(SEPARATOR_RE, " ").trim();
  if (options.stripArabicArticle) s = s.split(" ").map(stripArabicArticle).join(" ");
  return s;
}

export interface TokenizeOptions extends NormalizeOptions {
  /** At most this many tokens are kept (bounds ranking cost). Default 16. */
  readonly maxTokens?: number;
}

export const DEFAULT_MAX_TOKENS = 16;

/** Normalised tokens in input order. Duplicates are kept (a repeated word is still one token per occurrence). */
export function tokenize(input: string, options: TokenizeOptions = {}): string[] {
  const text = normalizeText(input, options);
  if (!text) return [];
  const tokens = text.split(" ");
  const max = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  return tokens.length > max ? tokens.slice(0, max) : tokens;
}
