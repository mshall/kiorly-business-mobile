import { I18nManager, Platform } from "react-native";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import ar from "./locales/ar.json";
import { clinicStrings } from "./modules/clinic";
import { clinicB2bStrings } from "./modules/clinic-b2b";
import { clinicCreditStrings } from "./modules/clinic-credit";
import { clinicSettlementStrings } from "./modules/clinic-settlement";
import { clinicLabOrderStrings } from "./modules/clinic-lab-orders";
import { clinicRadiologyStrings } from "./modules/clinic-radiology";
import { clinicErxStrings } from "./modules/clinic-erx";
import { clinicRegistrationStrings } from "./modules/clinic-registrations";
import { clinicIdentityStrings } from "./modules/clinic-identity";
import { verticalsMobileStrings } from "./modules/verticals-mobile";
import { deskPayStrings } from "./modules/desk-pay";
import { qrSaveStrings } from "./modules/qr-save";
import { pharmacyStrings } from "./modules/pharmacy";
import { wcStaffStrings } from "./modules/wc-staff";
import { onboardingStrings } from "./modules/onboarding";
import { labStrings } from "./modules/lab";
import { pharmacyGrowthStrings } from "./modules/pharmacy-growth";
import { labGrowthStrings } from "./modules/lab-growth";
import { dentalStrings } from "./modules/dental";
import { dentalProductStrings } from "./modules/dental-product";
import { dentalWorkStrings } from "./modules/dental-work";
import { statusStrings } from "./modules/status";
import { workspaceStrings } from "./modules/workspace";
import { prefs } from "@/lib/storage";
import { buildServed, frFiles, esFiles, merge } from "./lang/catalogues";
import { LANGS, digitSystemFor, intlTag, isRtlLang, restoreLang, toDigits, toLang, type Lang } from "./lang/languages";
import { readPreference, writePreference, type PrefIO } from "./lang/pref";
import { createSwitcher, type IO, type SwitchResult } from "./lang/switch";
import { handleRestart } from "./restart";

export type { Lang } from "./lang/languages";
export { isRtlLang };
type Dict = Record<string, unknown>;
type Bundle = { en: Dict; ar: Dict };
/** One entry per English/Arabic product module, in merge order (later files win a key conflict). The French and Spanish files mirror this order in ./lang/catalogues.ts. */
export const SOURCES: Record<string, Bundle> = { clinic: clinicStrings, "clinic-b2b": clinicB2bStrings, "clinic-credit": clinicCreditStrings, "clinic-settlement": clinicSettlementStrings, "clinic-lab-orders": clinicLabOrderStrings, "clinic-radiology": clinicRadiologyStrings, "clinic-erx": clinicErxStrings, "clinic-registrations": clinicRegistrationStrings, "clinic-identity": clinicIdentityStrings, "qr-save": qrSaveStrings, pharmacy: pharmacyStrings, lab: labStrings, "pharmacy-growth": pharmacyGrowthStrings, "lab-growth": labGrowthStrings, dental: dentalStrings, "dental-product": dentalProductStrings, "dental-work": dentalWorkStrings, status: statusStrings, "verticals-mobile": verticalsMobileStrings, "desk-pay": deskPayStrings, "wc-staff": wcStaffStrings, onboarding: onboardingStrings, workspace: workspaceStrings };
const BUNDLES: Bundle[] = Object.values(SOURCES);
/** The core catalogue (ar and en JSON), exposed with the module sources so the coverage test can compare every file. */
export const BASE_SOURCE: Bundle = { en: en as Dict, ar: ar as Dict };
const base: Record<"en" | "ar", Dict> = { en: en as Dict, ar: ar as Dict };
const fr = buildServed(frFiles), es = buildServed(esFiles);
/** Review state of the two new languages: T3 keys are written (NEEDS_NATIVE_REVIEW) but held, so they fall back to English, then Arabic (contract fallback policy). */
export const heldKeys = { fr: fr.held, es: es.held } as const;
/** Core strings + one bundle per product module (src/i18n/modules/<product>.ts, keys under `<product>.*`), merged per language in one loop. */
export const resources: Record<Lang, { translation: Dict }> = {
  en: { translation: merge(base.en, ...BUNDLES.map((b) => b.en)) },
  ar: { translation: merge(base.ar, ...BUNDLES.map((b) => b.ar)) },
  fr: { translation: fr.served },
  es: { translation: es.served },
};
for (const l of LANGS) if (!resources[l]) throw new Error(`i18n: no bundle for ${l}`);

/** Number-system user setting (never set by language alone): Western numerals everywhere by default (founder rule of 28 Nov 2026). */
let numeralPref: "latn" | "arab" | null = null;
export const setNumeralPreference = (d: "latn" | "arab" | null) => { numeralPref = d; };

/**
 * i18next 27 dropped `interpolation.format`; the supported hook is a `formatter` module. With `alwaysFormat` every interpolated value goes through it: numbers get the language's numeral
 * system and, in French and Spanish, their own separators ("1 234,5"); string params (names, order numbers, lot ids) pass through untouched. `{{x, number}}` style formats are not used.
 */
const numberFormatter = {
  type: "formatter" as const,
  init() {},
  add() {},
  addCached() {},
  format: (value: unknown, _fmt?: string, lng?: string) => {
    if (typeof value !== "number" || !lng) return value as string;
    const l = toLang(lng);
    if (l === "fr" || l === "es") { try { return new Intl.NumberFormat(intlTag(l), { maximumFractionDigits: 6 }).format(value); } catch { return String(value); } }
    return l === "ar" ? toDigits(String(value), digitSystemFor(l, numeralPref)) : (value as unknown as string);
  },
};

void i18n.use(initReactI18next).use(numberFormatter).init({
  resources,
  lng: "ar", // Arabic-first (KX-03 §03)
  fallbackLng: { fr: ["en", "ar"], es: ["en", "ar"], ar: ["en"], default: ["en"] },
  // Numbers interpolated into strings go through the formatter above; string params (names, order numbers, lot ids) are passed through untouched.
  interpolation: { escapeValue: false, alwaysFormat: true },
  initAsync: false,
});

/** Applies layout direction. Returns true when a native restart is required for the direction to flip. Only Arabic is right-to-left: en, fr and es never need a restart between them. */
export function applyDirection(lang: string): boolean {
  const rtl = isRtlLang(lang);
  if (Platform.OS === "web") {
    if (typeof document !== "undefined") {
      document.documentElement.dir = rtl ? "rtl" : "ltr";
      document.documentElement.lang = lang;
    }
    return false;
  }
  I18nManager.allowRTL(true);
  return I18nManager.isRTL !== rtl;
}

const prefIO: PrefIO = { get: (k) => prefs.get(k), set: (k, v) => prefs.set(k, v), now: () => Date.now() };

/** OS language tags, newest first. Lazy and guarded: a missing native module never blocks start-up. */
function systemTags(): string[] {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-localization") as { getLocales?: () => { languageTag?: string }[] };
    return (mod.getLocales?.() ?? []).map((x) => x.languageTag ?? "").filter(Boolean);
  } catch { return []; }
}

const io: IO = {
  native: Platform.OS !== "web",
  get: (k) => prefs.get(k),
  set: (k, v) => prefs.set(k, v),
  remove: (k) => prefs.remove(k),
  readPref: () => readPreference(prefIO),
  writePref: (l) => writePreference(prefIO, l),
  nativeIsRtl: () => I18nManager.isRTL,
  forceRtl: (rtl) => { if (Platform.OS === "web") return; I18nManager.allowRTL(true); I18nManager.forceRTL(rtl); },
  changeLanguage: async (l) => { await i18n.changeLanguage(l); applyDirection(l); },
  current: () => toLang(i18n.language),
  reload: async () => (await handleRestart({ force: false })) === "reloaded",
  now: () => Date.now(),
  newId: () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
};
export const switcher = createSwitcher(io);

/** Loads the saved language (default ar) and applies RTL. Call once before first render. Also finishes or abandons a half-done switch (kill mid-switch, resume). */
export async function bootstrapI18n(): Promise<{ lang: Lang; needsRestart: boolean; resumeRoute?: string }> {
  const saved = await readPreference(prefIO);
  const { lang } = restoreLang(saved, systemTags());
  await i18n.changeLanguage(lang);
  const needsRestart = applyDirection(lang);
  if (needsRestart && Platform.OS !== "web") I18nManager.forceRTL(isRtlLang(lang));
  const rec = await switcher.reconcile();
  return { lang, needsRestart: needsRestart && !rec.reloading, ...(rec.route ? { resumeRoute: rec.route } : {}) };
}

/** Switches language: serialised, written once, restarts only when the direction flips (Arabic <-> a Latin language). */
export const switchLanguage = (lang: unknown): Promise<SwitchResult> => switcher.setLanguage(lang);
/** Legacy shape: resolves true when a native restart is (or was) needed for the direction to flip. */
export async function setLanguage(lang: Lang): Promise<boolean> {
  const r = await switcher.setLanguage(lang);
  return r.ok ? r.restarting || r.needsManualRestart : false;
}

export default i18n;
