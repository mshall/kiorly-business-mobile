export const A11Y_LOCALES = ["ar", "en", "fr", "es"] as const;
export type A11yLocale = (typeof A11Y_LOCALES)[number];
export const isRtlLocale = (l: string): boolean => l === "ar";

/**
 * Review status per language. Arabic and English are author drafts; French and Spanish are machine drafts. Human review gates exposure of
 * clinical, legal and consent wording, not the build; these strings are generic interface wording and claim no legal or clinical effect (tests scan for it).
 */
export const STRING_REVIEW_STATUS: Record<A11yLocale, "DRAFT" | "MACHINE_DRAFT"> = { ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" };

export const A11Y_STRING_KEYS = [
  "loading", "loaded", "error", "retry", "required", "optional", "selected", "notSelected", "expanded", "collapsed",
  "closeDialog", "skipToContent", "progress", "itemOf",
] as const;
export type A11yStringKey = (typeof A11Y_STRING_KEYS)[number];

export const A11Y_STRINGS: Record<A11yLocale, Record<A11yStringKey, string>> = {
  en: {
    loading: "Loading", loaded: "Content loaded", error: "Something went wrong", retry: "Try again", required: "Required", optional: "Optional",
    selected: "Selected", notSelected: "Not selected", expanded: "Expanded", collapsed: "Collapsed", closeDialog: "Close dialog",
    skipToContent: "Skip to main content", progress: "Step {current} of {total}", itemOf: "Item {index} of {total}",
  },
  ar: {
    loading: "جارٍ التحميل", loaded: "تم تحميل المحتوى", error: "حدث خطأ ما", retry: "حاول مرة أخرى", required: "مطلوب", optional: "اختياري",
    selected: "محدد", notSelected: "غير محدد", expanded: "موسّع", collapsed: "مطوي", closeDialog: "إغلاق النافذة",
    skipToContent: "انتقل إلى المحتوى الرئيسي", progress: "الخطوة {current} من {total}", itemOf: "العنصر {index} من {total}",
  },
  fr: {
    loading: "Chargement", loaded: "Contenu chargé", error: "Une erreur est survenue", retry: "Réessayer", required: "Obligatoire", optional: "Facultatif",
    selected: "Sélectionné", notSelected: "Non sélectionné", expanded: "Développé", collapsed: "Réduit", closeDialog: "Fermer la boîte de dialogue",
    skipToContent: "Aller au contenu principal", progress: "Étape {current} sur {total}", itemOf: "Élément {index} sur {total}",
  },
  es: {
    loading: "Cargando", loaded: "Contenido cargado", error: "Ocurrió un error", retry: "Intentar de nuevo", required: "Obligatorio", optional: "Opcional",
    selected: "Seleccionado", notSelected: "No seleccionado", expanded: "Expandido", collapsed: "Contraído", closeDialog: "Cerrar el cuadro de diálogo",
    skipToContent: "Saltar al contenido principal", progress: "Paso {current} de {total}", itemOf: "Elemento {index} de {total}",
  },
};

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const toArabicIndic = (s: string): string => s.replace(/[0-9]/g, (d) => ARABIC_INDIC[Number(d)]!);

/**
 * Fills `{name}` placeholders in one pass over the template (a value that looks like a placeholder is never expanded). A missing parameter becomes
 * empty text. Digits stay Latin by default in every language (identifiers, doses and money are read the same everywhere); `numerals: "arab"`
 * converts inserted digits for Arabic only. Unknown locale falls back to English; an unknown key returns the key.
 */
export function a11yString(locale: A11yLocale, key: A11yStringKey, params: Record<string, string | number> = {}, opts: { numerals?: "latin" | "arab" } = {}): string {
  const table = (A11Y_STRINGS as Record<string, Record<string, string>>)[locale] ?? A11Y_STRINGS.en;
  const template = table[key];
  if (template === undefined) return key;
  const arab = opts.numerals === "arab" && locale === "ar";
  return template.replace(/\{([a-zA-Z]+)\}/g, (_m, name: string) => {
    const v = Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : "";
    return arab ? toArabicIndic(v) : v;
  });
}

/** Builds a screen reader label from parts: empty parts are skipped, the separator follows the language (Arabic comma in Arabic). */
export function joinLabelParts(parts: ReadonlyArray<string | null | undefined>, locale: A11yLocale): string {
  return parts.filter((p): p is string => typeof p === "string" && p.trim().length > 0).map((p) => p.trim()).join(locale === "ar" ? "، " : ", ");
}
