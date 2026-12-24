/** Print locales: four languages everywhere (ar, en, fr, es). Arabic is right-to-left; the others left-to-right. */
export const PRINT_LOCALES = ["ar", "en", "fr", "es"] as const;
export type PrintLocale = (typeof PRINT_LOCALES)[number];
export type PrintDirection = "ltr" | "rtl";
/** latn = 0-9, arab = Arabic-Indic digits U+0660..U+0669. */
export type NumeralSystem = "latn" | "arab";

/** Unknown or missing stays Arabic: this is the existing Clinic thermal behaviour. Accepts tags such as "ar-EG" or "fr_FR". */
export function normalizeLocale(input: string | null | undefined, fallback: PrintLocale = "ar"): PrintLocale {
  const base = (input ?? "").toLowerCase().split(/[-_]/)[0];
  return (PRINT_LOCALES as readonly string[]).includes(base!) ? (base as PrintLocale) : fallback;
}

export const directionOf = (locale: PrintLocale): PrintDirection => (locale === "ar" ? "rtl" : "ltr");

/**
 * Numeral policy. Receipts and labels carry money and identifiers: digits stay as written (Latin) in every locale unless the caller opts in to
 * Arabic-Indic digits for an Arabic document. Nothing here ever reformats an amount (grouping and decimals are the caller's, see formatDecimalString).
 */
export function defaultNumerals(_locale: PrintLocale): NumeralSystem { return "latn"; }

const ARABIC_INDIC_ZERO = 0x0660;
/** Convert 0-9 to Arabic-Indic digits ("arab") or back. Other characters are untouched. */
export function localizeDigits(text: string, system: NumeralSystem): string {
  if (system === "latn") return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (c) => String(c.codePointAt(0)! >= 0x06f0 ? c.codePointAt(0)! - 0x06f0 : c.codePointAt(0)! - ARABIC_INDIC_ZERO));
  return text.replace(/[0-9]/g, (c) => String.fromCodePoint(ARABIC_INDIC_ZERO + Number(c)));
}

const SEPARATORS: Record<PrintLocale, { group: string; decimal: string }> = {
  ar: { group: ",", decimal: "." },
  en: { group: ",", decimal: "." },
  fr: { group: "\u202F", decimal: "," }, // narrow no-break space keeps "12 345,00" in one word
  es: { group: ".", decimal: "," },
};
const ARABIC_SEPARATORS = { group: "\u066C", decimal: "\u066B" };

/**
 * Decimal STRING formatting without floating point: "-1234567.5" -> "-1,234,567.5". Only plain decimal strings are accepted ("12", "-3.40").
 * Returns null for anything else so callers never print a guessed number.
 */
export function formatDecimalString(value: string, locale: PrintLocale, opts: { numerals?: NumeralSystem; minFraction?: number } = {}): string | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!m) return null;
  const numerals = opts.numerals ?? defaultNumerals(locale);
  const sep = numerals === "arab" && locale === "ar" ? ARABIC_SEPARATORS : SEPARATORS[locale];
  let int = m[2]!.replace(/^0+(?=\d)/, "");
  if (locale !== "es" || int.length > 4) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep.group); // Spanish does not group four-digit numbers (RAE)
  let frac = m[3] ?? "";
  while (frac.length < (opts.minFraction ?? 0)) frac += "0";
  const text = `${m[1]}${int}${frac ? sep.decimal + frac : ""}`;
  return numerals === "arab" ? localizeDigits(text, "arab") : text;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/**
 * Deterministic date and time: "DD/MM/YYYY HH:mm" in every locale, from an ISO-8601 instant plus a fixed UTC offset in minutes. It never reads the device clock
 * or time zone, so a reprint of the same job prints the same line.
 */
export function formatDateTime(iso: string, opts: { offsetMinutes?: number; numerals?: NumeralSystem } = {}): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t + (opts.offsetMinutes ?? 0) * 60_000);
  const text = `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  return opts.numerals === "arab" ? localizeDigits(text, "arab") : text;
}
