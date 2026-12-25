import type { MediaLocale, MediaResult } from "./types";

export const MEDIA_LOCALES: readonly MediaLocale[] = ["ar", "en", "fr", "es"];
export type MediaMessageKey =
  | "media.optimized" | "media.unchanged" | "media.clinical_unchanged" | "media.best_effort" | "media.too_large" | "media.unsupported" | "media.disabled" | "media.invalid" | "media.failed";
export const MEDIA_MESSAGE_KEYS: readonly MediaMessageKey[] = [
  "media.optimized", "media.unchanged", "media.clinical_unchanged", "media.best_effort", "media.too_large", "media.unsupported", "media.disabled", "media.invalid", "media.failed",
];
/** Arabic and English are author drafts; French and Spanish are machine drafts awaiting human review (the wording is not clinical or legal). */
export const MEDIA_STRING_REVIEW_STATUS: Record<MediaLocale, "DRAFT" | "MACHINE_DRAFT"> = { ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" };

/** UI text: nothing about the picture content. */
export const MEDIA_MESSAGES: Readonly<Record<MediaLocale, Readonly<Record<MediaMessageKey, string>>>> = Object.freeze({
  en: {
    "media.optimized": "The photo was resized for upload. Location details were removed.",
    "media.unchanged": "The photo is already small enough and is sent as it is.",
    "media.clinical_unchanged": "This image is kept exactly as captured and is not resized.",
    "media.best_effort": "The photo is still larger than usual. It will upload, but it may take longer.",
    "media.too_large": "This photo is too large to upload. Choose a smaller one or take it again.",
    "media.unsupported": "This device or file type cannot resize photos. The original is sent.",
    "media.disabled": "Photo resizing is switched off right now. The original is sent.",
    "media.invalid": "This file cannot be read as a photo. Choose another one.",
    "media.failed": "The photo could not be prepared. Try again or choose another one.",
  },
  ar: {
    "media.optimized": "تم تصغير حجم الصورة للرفع وتمت إزالة بيانات الموقع.",
    "media.unchanged": "حجم الصورة مناسب أصلا وسيتم إرسالها كما هي.",
    "media.clinical_unchanged": "تُحفظ هذه الصورة كما التُقطت تماما ولا يتم تغيير حجمها.",
    "media.best_effort": "ما زالت الصورة أكبر من المعتاد. سيتم رفعها لكن قد يستغرق ذلك وقتا أطول.",
    "media.too_large": "الصورة كبيرة جدا للرفع. اختر صورة أصغر أو التقطها من جديد.",
    "media.unsupported": "لا يستطيع هذا الجهاز أو هذا النوع من الملفات تصغير الصور. سيتم إرسال الأصل.",
    "media.disabled": "تصغير الصور متوقف حاليا. سيتم إرسال الأصل.",
    "media.invalid": "لا يمكن قراءة هذا الملف كصورة. اختر ملفا آخر.",
    "media.failed": "تعذر تجهيز الصورة. حاول مرة أخرى أو اختر صورة أخرى.",
  },
  fr: {
    "media.optimized": "La photo a été redimensionnée pour l'envoi. Les données de localisation ont été retirées.",
    "media.unchanged": "La photo est déjà assez légère et est envoyée telle quelle.",
    "media.clinical_unchanged": "Cette image est conservée exactement comme capturée et n'est pas redimensionnée.",
    "media.best_effort": "La photo reste plus lourde que d'habitude. Elle sera envoyée, mais cela peut prendre plus de temps.",
    "media.too_large": "Cette photo est trop lourde pour être envoyée. Choisissez-en une plus petite ou reprenez-la.",
    "media.unsupported": "Cet appareil ou ce type de fichier ne peut pas redimensionner les photos. L'original est envoyé.",
    "media.disabled": "Le redimensionnement des photos est désactivé pour le moment. L'original est envoyé.",
    "media.invalid": "Ce fichier ne peut pas être lu comme une photo. Choisissez-en un autre.",
    "media.failed": "La photo n'a pas pu être préparée. Réessayez ou choisissez-en une autre.",
  },
  es: {
    "media.optimized": "La foto se redimensionó para subirla. Se quitaron los datos de ubicación.",
    "media.unchanged": "La foto ya es lo bastante pequeña y se envía tal cual.",
    "media.clinical_unchanged": "Esta imagen se conserva exactamente como se capturó y no se redimensiona.",
    "media.best_effort": "La foto sigue siendo más grande de lo habitual. Se subirá, pero puede tardar más.",
    "media.too_large": "Esta foto es demasiado grande para subirla. Elija una más pequeña o vuelva a tomarla.",
    "media.unsupported": "Este dispositivo o tipo de archivo no puede redimensionar fotos. Se envía el original.",
    "media.disabled": "El cambio de tamaño de fotos está desactivado por ahora. Se envía el original.",
    "media.invalid": "Este archivo no se puede leer como foto. Elija otro.",
    "media.failed": "No se pudo preparar la foto. Inténtelo de nuevo o elija otra.",
  },
});

/** Unknown locale falls back to English explicitly (never to an empty string). */
export function mediaString(locale: MediaLocale, key: MediaMessageKey): string {
  const table = Object.prototype.hasOwnProperty.call(MEDIA_MESSAGES, locale) ? MEDIA_MESSAGES[locale] : MEDIA_MESSAGES.en;
  return table[key];
}

export function messageForResult(result: Pick<MediaResult, "status" | "reason">, locale: MediaLocale): string {
  switch (result.status) {
    case "optimized": return mediaString(locale, "media.optimized");
    case "unchanged": return mediaString(locale, result.reason === "CLINICAL_ORIGINAL" ? "media.clinical_unchanged" : "media.unchanged");
    case "best_effort": return mediaString(locale, "media.best_effort");
    case "too_large": return mediaString(locale, "media.too_large");
    case "unsupported": return mediaString(locale, "media.unsupported");
    case "disabled": return mediaString(locale, "media.disabled");
    case "invalid": return mediaString(locale, "media.invalid");
    case "failed": return mediaString(locale, "media.failed");
  }
}
