export const LAYOUT_LOCALES = ["ar", "en", "fr", "es"] as const;
export type LayoutLocale = (typeof LAYOUT_LOCALES)[number];
/** Arabic and English are author drafts; French and Spanish are machine drafts awaiting human review. */
export const LAYOUT_STRING_REVIEW_STATUS: Record<LayoutLocale, "DRAFT" | "MACHINE_DRAFT"> = { ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" };

/** Accessible names for the regions of an adaptive screen. */
export const LAYOUT_STRING_KEYS = ["listPane", "detailPane", "navigation", "backToList"] as const;
export type LayoutStringKey = (typeof LAYOUT_STRING_KEYS)[number];

export const LAYOUT_STRINGS: Record<LayoutLocale, Record<LayoutStringKey, string>> = {
  en: { listPane: "List", detailPane: "Details", navigation: "Navigation", backToList: "Back to list" },
  ar: { listPane: "القائمة", detailPane: "التفاصيل", navigation: "التنقل", backToList: "العودة إلى القائمة" },
  fr: { listPane: "Liste", detailPane: "Détails", navigation: "Navigation", backToList: "Retour à la liste" },
  es: { listPane: "Lista", detailPane: "Detalles", navigation: "Navegación", backToList: "Volver a la lista" },
};

/** Unknown locale falls back to English; an unknown key returns the key. */
export function layoutString(locale: LayoutLocale, key: LayoutStringKey): string {
  const table = (LAYOUT_STRINGS as Record<string, Record<string, string>>)[locale] ?? LAYOUT_STRINGS.en;
  return table[key] ?? key;
}
