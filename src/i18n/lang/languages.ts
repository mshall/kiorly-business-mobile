import { DEFAULT_REGISTRY, DEFAULT_SUPPORT, explicitLocaleChoice, localeDef, localeSupportFromFlags, resolveLocale, toLegacyLocale, toLocaleId, type LocaleSupport } from "@kiorly/contracts/i18n";

/** Programme KIORLY_I18N_FR_ES (W2-BM-1): the four languages of Kiorly for Business, from the shared contract (@kiorly/contracts 1.91.0 `/i18n`).
 *  Pure module (no React Native import) so the restore matrix and the transitions are testable without a device. */
export type Lang = "ar" | "en" | "fr" | "es";
/** Fixed order on every surface (design rules section 4): العربية, English, Français, Español. Never a flag, never translated. */
export const LANGS: readonly Lang[] = ["ar", "en", "fr", "es"] as const;
export const AUTONYM: Readonly<Record<Lang, string>> = Object.freeze(Object.fromEntries(LANGS.map((l) => [l, localeDef(l).autonym])) as Record<Lang, string>);
/** Short code on the compact trigger (Latin, LTR). */
export const SHORT: Readonly<Record<Lang, string>> = Object.freeze({ ar: "AR", en: "EN", fr: "FR", es: "ES" });

export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);
/** Only Arabic is right-to-left. fr and es are LTR, so en <-> fr <-> es never needs a native restart. */
export const isRtlLang = (l: string) => l.startsWith("ar");
/** Maps any i18next language string (`fr-FR`, `es_MX`) onto the four, defaulting to Arabic (the platform default). */
export const toLang = (v: string | null | undefined): Lang => { const id = v ? toLocaleId(v) : null; return isLang(id) ? id : "ar"; };
/** What an API, push service or `{ar,en}` data field that predates the four-language contract understands (fr and es map to en). Never send fr or es to such a consumer. */
export const legacyLang = (l: string): "ar" | "en" => toLegacyLocale(toLang(l));

/** Intl locale tag per language. English keeps the app's existing `en-GB` (24-hour times); the others come from the contract. Western digits for all (founder rule of 28 Nov 2026). */
export const intlTag = (l: string): string => { const id = toLang(l); return id === "en" ? "en-GB" : id === "ar" ? "ar-EG-u-nu-latn" : `${localeDef(id).intl}-u-nu-latn`; };

/** Digit system per language: the contract default (`latn` for all four). Arabic-Indic digits stay a user setting that is never switched on by language alone. */
export type DigitSystem = "latn" | "arab";
export const digitSystemFor = (l: string, userSetting?: DigitSystem | null): DigitSystem => (toLang(l) === "ar" && userSetting === "arab" ? "arab" : "latn");
const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
export const toDigits = (text: string, system: DigitSystem): string => (system === "arab" ? text.replace(/[0-9]/g, (d) => ARABIC_INDIC[Number(d)] ?? d) : text);

// ---- rollout flags: platform.i18n_fr and platform.i18n_es, OFF by default (fail closed) ----
let flags: { fr: boolean; es: boolean } = { fr: false, es: false };
let support: LocaleSupport = DEFAULT_SUPPORT;
const listeners = new Set<() => void>();
const envOn = (v: string | undefined) => v === "1" || v === "true";

/** Internal and preview builds can switch a language on with EXPO_PUBLIC_I18N_FR / EXPO_PUBLIC_I18N_ES (never set in a production profile). */
export const envFlags = (env: Record<string, string | undefined> = process.env): { fr: boolean; es: boolean } => ({ fr: envOn(env.EXPO_PUBLIC_I18N_FR), es: envOn(env.EXPO_PUBLIC_I18N_ES) });

export function setLanguageFlags(next: { fr?: boolean | null; es?: boolean | null }): void {
  const env = envFlags();
  const merged = { fr: next.fr === true || env.fr, es: next.es === true || env.es };
  if (merged.fr === flags.fr && merged.es === flags.es) return;
  flags = merged;
  support = localeSupportFromFlags((k) => (k === "platform.i18n_fr" ? flags.fr : k === "platform.i18n_es" ? flags.es : false));
  listeners.forEach((f) => { try { f(); } catch { /* a listener must never break rollout */ } });
}
setLanguageFlags({});
export const languageSupport = (): LocaleSupport => support;
export const selectableLangs = (): Lang[] => LANGS.filter((l) => support[l]?.selectable === true);
export const isSelectable = (l: string): boolean => isLang(l) && support[l]?.selectable === true;
export const onLanguageSupportChange = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

// ---- restore ----
/** The first OS language that maps to one of the four. A new install follows it only for fr or es when that language is on (Arabic-first stays for everyone else, KX-03 section 03). */
export function systemChoice(tags: readonly string[] | null | undefined, sup: LocaleSupport = support): string[] {
  for (const t of (tags ?? []).slice(0, 8)) {
    const id = typeof t === "string" ? toLocaleId(t) : null;
    if (!id) continue;
    return (id === "fr" || id === "es") && sup[id]?.selectable === true ? [id] : [];
  }
  return [];
}

export interface Restored { lang: Lang; source: "device" | "system" | "market" | "platform"; rejected: number }

/** Restores a saved language. Corrupted, missing, unsupported or not-yet-enabled values never throw and never stay: they fall to the OS language (fr, es only), then Arabic.
 *  Saved "ar" and "en" keep working; a saved "fr" while the flag is off shows Arabic until the flag is on (the stored value is kept, not erased). */
export function restoreLang(saved: unknown, systemTags?: readonly string[] | null, sup: LocaleSupport = support): Restored {
  const device = typeof saved === "string" ? saved.slice(0, 40) : null;
  const r = resolveLocale({ device, system: systemChoice(systemTags, sup), market: "ar" }, DEFAULT_REGISTRY, sup);
  const source = r.source === "device" || r.source === "system" || r.source === "market" ? r.source : "platform";
  return { lang: toLang(r.locale), source, rejected: r.rejected.length };
}

/** The only way a value may be saved: the person picked it and it is selectable now. */
export function validChoice(v: unknown, sup: LocaleSupport = support): Lang | null {
  const c = explicitLocaleChoice(v, DEFAULT_REGISTRY, sup);
  return c.ok && isLang(c.locale) ? c.locale : null;
}
