import type { NfcResult } from "./reader";
import type { NfcLocale } from "./types";

export const NFC_LOCALES: readonly NfcLocale[] = ["ar", "en", "fr", "es"];
export type NfcMessageKey = "nfc.hold_near" | "nfc.read" | "nfc.cancelled" | "nfc.timeout" | "nfc.invalid_tag" | "nfc.failed" | "nfc.busy" | "nfc.unsupported" | "nfc.turn_on" | "nfc.unavailable" | "nfc.disabled" | "nfc.unknown_identity";
export const NFC_MESSAGE_KEYS: readonly NfcMessageKey[] = ["nfc.hold_near", "nfc.read", "nfc.cancelled", "nfc.timeout", "nfc.invalid_tag", "nfc.failed", "nfc.busy", "nfc.unsupported", "nfc.turn_on", "nfc.unavailable", "nfc.disabled", "nfc.unknown_identity"];
/** Arabic and English are author drafts; French and Spanish are machine drafts awaiting human review (the wording is not clinical or legal). */
export const NFC_STRING_REVIEW_STATUS: Record<NfcLocale, "DRAFT" | "MACHINE_DRAFT"> = { ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" };

/** UI text: no tag content, no name, no health detail. Apps announce these through the accessibility package (no UI here). */
export const NFC_MESSAGES: Readonly<Record<NfcLocale, Readonly<Record<NfcMessageKey, string>>>> = Object.freeze({
  en: {
    "nfc.hold_near": "Hold your phone near the tag and keep it still.",
    "nfc.read": "Tag read.",
    "nfc.cancelled": "Scan cancelled.",
    "nfc.timeout": "No tag was found in time. Try again or enter the code by hand.",
    "nfc.invalid_tag": "This tag is not a Kiorly tag. Try another tag or enter the code by hand.",
    "nfc.failed": "The tag could not be read. Try again or enter the code by hand.",
    "nfc.busy": "A scan is already running.",
    "nfc.unsupported": "This device cannot read tags. Enter the code by hand instead.",
    "nfc.turn_on": "NFC is turned off. Turn it on in the phone settings, then try again.",
    "nfc.unavailable": "Tag reading is not ready. Try again or enter the code by hand.",
    "nfc.disabled": "Tag reading is switched off right now. Enter the code by hand instead.",
    "nfc.unknown_identity": "This tag is not linked to anyone. Enter the details by hand instead.",
  },
  ar: {
    "nfc.hold_near": "قرب هاتفك من الشريحة وثبته دون حركة.",
    "nfc.read": "تمت قراءة الشريحة.",
    "nfc.cancelled": "تم إلغاء المسح.",
    "nfc.timeout": "لم يتم العثور على شريحة في الوقت المحدد. حاول مرة أخرى أو أدخل الرمز يدويا.",
    "nfc.invalid_tag": "هذه الشريحة ليست شريحة كيورلي. جرب شريحة أخرى أو أدخل الرمز يدويا.",
    "nfc.failed": "تعذرت قراءة الشريحة. حاول مرة أخرى أو أدخل الرمز يدويا.",
    "nfc.busy": "هناك عملية مسح قيد التشغيل بالفعل.",
    "nfc.unsupported": "هذا الجهاز لا يستطيع قراءة الشرائح. أدخل الرمز يدويا بدلا من ذلك.",
    "nfc.turn_on": "خاصية NFC متوقفة. شغلها من إعدادات الهاتف ثم حاول مرة أخرى.",
    "nfc.unavailable": "قراءة الشرائح غير جاهزة. حاول مرة أخرى أو أدخل الرمز يدويا.",
    "nfc.disabled": "قراءة الشرائح متوقفة حاليا. أدخل الرمز يدويا بدلا من ذلك.",
    "nfc.unknown_identity": "هذه الشريحة غير مرتبطة بأي شخص. أدخل البيانات يدويا بدلا من ذلك.",
  },
  fr: {
    "nfc.hold_near": "Approchez votre téléphone de la puce et ne bougez plus.",
    "nfc.read": "Puce lue.",
    "nfc.cancelled": "Lecture annulée.",
    "nfc.timeout": "Aucune puce trouvée à temps. Réessayez ou saisissez le code à la main.",
    "nfc.invalid_tag": "Cette puce n'est pas une puce Kiorly. Essayez une autre puce ou saisissez le code à la main.",
    "nfc.failed": "La puce n'a pas pu être lue. Réessayez ou saisissez le code à la main.",
    "nfc.busy": "Une lecture est déjà en cours.",
    "nfc.unsupported": "Cet appareil ne peut pas lire les puces. Saisissez plutôt le code à la main.",
    "nfc.turn_on": "Le NFC est désactivé. Activez-le dans les réglages du téléphone puis réessayez.",
    "nfc.unavailable": "La lecture de puce n'est pas prête. Réessayez ou saisissez le code à la main.",
    "nfc.disabled": "La lecture de puce est désactivée pour le moment. Saisissez plutôt le code à la main.",
    "nfc.unknown_identity": "Cette puce n'est liée à personne. Saisissez plutôt les informations à la main.",
  },
  es: {
    "nfc.hold_near": "Acerca el teléfono a la etiqueta y mantenlo quieto.",
    "nfc.read": "Etiqueta leída.",
    "nfc.cancelled": "Lectura cancelada.",
    "nfc.timeout": "No se encontró ninguna etiqueta a tiempo. Inténtalo de nuevo o escribe el código a mano.",
    "nfc.invalid_tag": "Esta etiqueta no es una etiqueta de Kiorly. Prueba otra o escribe el código a mano.",
    "nfc.failed": "No se pudo leer la etiqueta. Inténtalo de nuevo o escribe el código a mano.",
    "nfc.busy": "Ya hay una lectura en curso.",
    "nfc.unsupported": "Este dispositivo no puede leer etiquetas. Escribe el código a mano.",
    "nfc.turn_on": "El NFC está desactivado. Actívalo en los ajustes del teléfono y vuelve a intentarlo.",
    "nfc.unavailable": "La lectura de etiquetas no está lista. Inténtalo de nuevo o escribe el código a mano.",
    "nfc.disabled": "La lectura de etiquetas está desactivada por ahora. Escribe el código a mano.",
    "nfc.unknown_identity": "Esta etiqueta no está vinculada a nadie. Escribe los datos a mano.",
  },
});

/** Unknown locale falls back to English (explicit: the table is closed to four languages). */
export const nfcString = (locale: NfcLocale, key: NfcMessageKey): string => (NFC_MESSAGES[locale] ?? NFC_MESSAGES.en)[key];

export function messageForResult(result: NfcResult, locale: NfcLocale): string {
  const key: NfcMessageKey = (() => {
    switch (result.status) {
      case "read": case "resolved": return "nfc.read";
      case "cancelled": return "nfc.cancelled";
      case "timeout": return "nfc.timeout";
      case "invalid_tag": return "nfc.invalid_tag";
      case "failed": return "reason" in result && result.reason === "BUSY" ? "nfc.busy" : "nfc.failed";
      case "unsupported": return "nfc.unsupported";
      case "unavailable": return "reason" in result && result.reason === "NFC_OFF" ? "nfc.turn_on" : "nfc.unavailable";
      case "disabled": return "nfc.disabled";
      case "unknown_identity": return "nfc.unknown_identity";
    }
  })();
  return nfcString(locale, key);
}
