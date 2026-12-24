export { normalizeText, tokenize, DEFAULT_MAX_INPUT_LENGTH, DEFAULT_MAX_TOKENS } from "./fold";
export type { NormalizeOptions, TokenizeOptions } from "./fold";
export { ARABIC_LETTER_MAP, foldArabicLetters, toAsciiDigits, digitsOnly, stripArabicArticle } from "./arabic";
export { ARABIC_MARKS_RE, SEPARATOR_RE_FALLBACK, SEPARATOR_RE_PROPS, ARABIC_RE } from "./charclasses";
