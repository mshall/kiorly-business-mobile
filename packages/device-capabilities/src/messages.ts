import type { DeviceCapMessageKey } from "./errors";
import type { DeviceCapabilitiesLocale } from "./types";

export const DEVICE_CAPABILITIES_LOCALES: readonly DeviceCapabilitiesLocale[] = ["ar", "en", "fr", "es"];

export const DEVICE_CAPABILITIES_MESSAGE_KEYS: readonly DeviceCapMessageKey[] = [
  "devicecap.copy.copied", "devicecap.copy.invalid", "devicecap.copy.unsupported", "devicecap.copy.failed", "devicecap.copy.disabled",
  "devicecap.paste.ok", "devicecap.paste.empty", "devicecap.paste.rejected", "devicecap.paste.refused", "devicecap.paste.failed",
  "devicecap.permission.granted", "devicecap.permission.denied", "devicecap.permission.undetermined", "devicecap.permission.restricted", "devicecap.permission.unknown",
  "devicecap.capability.available", "devicecap.capability.unavailable", "devicecap.capability.unknown",
  "devicecap.config_invalid",
];

export const DEVICE_CAPABILITIES_STRING_REVIEW_STATUS: Record<DeviceCapabilitiesLocale, "DRAFT" | "MACHINE_DRAFT"> = {
  ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT",
};

export const DEVICE_CAPABILITIES_MESSAGES: Readonly<Record<DeviceCapabilitiesLocale, Readonly<Record<DeviceCapMessageKey, string>>>> = Object.freeze({
  en: {
    "devicecap.copy.copied": "Copied to the clipboard.",
    "devicecap.copy.invalid": "There is nothing suitable to copy here.",
    "devicecap.copy.unsupported": "Copying to the clipboard is not available here.",
    "devicecap.copy.failed": "Could not copy to the clipboard. Try again.",
    "devicecap.copy.disabled": "Copy and paste helpers are switched off right now.",
    "devicecap.paste.ok": "Pasted text checked. Review it before saving.",
    "devicecap.paste.empty": "The clipboard is empty or nothing could be pasted.",
    "devicecap.paste.rejected": "The pasted text does not match what this field accepts.",
    "devicecap.paste.refused": "Tap Paste yourself to paste from the clipboard.",
    "devicecap.paste.failed": "The clipboard could not be read. Type the value instead.",
    "devicecap.permission.granted": "Permission is allowed.",
    "devicecap.permission.denied": "Permission is not allowed. You can change it in settings.",
    "devicecap.permission.undetermined": "Permission has not been asked for yet.",
    "devicecap.permission.restricted": "Permission is restricted on this device.",
    "devicecap.permission.unknown": "Permission state could not be confirmed.",
    "devicecap.capability.available": "This capability reported available.",
    "devicecap.capability.unavailable": "This capability reported not available.",
    "devicecap.capability.unknown": "This capability could not be confirmed on this device.",
    "devicecap.config_invalid": "This feature is not configured correctly.",
  },
  ar: {
    "devicecap.copy.copied": "تم النسخ إلى الحافظة.",
    "devicecap.copy.invalid": "لا يوجد محتوى مناسب للنسخ هنا.",
    "devicecap.copy.unsupported": "النسخ إلى الحافظة غير متاح هنا.",
    "devicecap.copy.failed": "تعذر النسخ إلى الحافظة. حاول مرة أخرى.",
    "devicecap.copy.disabled": "أدوات النسخ واللصق متوقفة الآن.",
    "devicecap.paste.ok": "تم فحص النص الملصق. راجعه قبل الحفظ.",
    "devicecap.paste.empty": "الحافظة فارغة أو لا يوجد نص يمكن لصقه.",
    "devicecap.paste.rejected": "النص الملصق لا يطابق الصيغة المطلوبة لهذا الحقل.",
    "devicecap.paste.refused": "اضغط زر اللصق بنفسك للصق من الحافظة.",
    "devicecap.paste.failed": "تعذر قراءة الحافظة. أدخل القيمة يدويا.",
    "devicecap.permission.granted": "الإذن مسموح.",
    "devicecap.permission.denied": "الإذن غير مسموح. يمكنك تغييره من الإعدادات.",
    "devicecap.permission.undetermined": "لم يُطلب الإذن بعد.",
    "devicecap.permission.restricted": "الإذن مقيد على هذا الجهاز.",
    "devicecap.permission.unknown": "تعذر تأكيد حالة الإذن.",
    "devicecap.capability.available": "أبلغت الميزة عن توفرها.",
    "devicecap.capability.unavailable": "أبلغت الميزة عن عدم توفرها.",
    "devicecap.capability.unknown": "تعذر تأكيد هذه الميزة على هذا الجهاز.",
    "devicecap.config_invalid": "هذه الميزة غير معدة بشكل صحيح.",
  },
  fr: {
    "devicecap.copy.copied": "Copié dans le presse-papiers.",
    "devicecap.copy.invalid": "Rien de valide à copier ici.",
    "devicecap.copy.unsupported": "La copie vers le presse-papiers n'est pas disponible ici.",
    "devicecap.copy.failed": "Impossible de copier dans le presse-papiers. Réessayez.",
    "devicecap.copy.disabled": "Les fonctions copier-coller sont désactivées pour le moment.",
    "devicecap.paste.ok": "Texte collé vérifié. Relisez-le avant d'enregistrer.",
    "devicecap.paste.empty": "Le presse-papiers est vide ou rien n'a pu être collé.",
    "devicecap.paste.rejected": "Le texte collé ne correspond pas au format attendu.",
    "devicecap.paste.refused": "Appuyez vous-même sur Coller pour coller depuis le presse-papiers.",
    "devicecap.paste.failed": "Impossible de lire le presse-papiers. Saisissez la valeur manuellement.",
    "devicecap.permission.granted": "Permission autorisée.",
    "devicecap.permission.denied": "Permission refusée. Vous pouvez la modifier dans les réglages.",
    "devicecap.permission.undetermined": "Permission pas encore demandée.",
    "devicecap.permission.restricted": "Permission restreinte sur cet appareil.",
    "devicecap.permission.unknown": "État de la permission non confirmé.",
    "devicecap.capability.available": "Cette fonctionnalité a indiqué être disponible.",
    "devicecap.capability.unavailable": "Cette fonctionnalité a indiqué être indisponible.",
    "devicecap.capability.unknown": "Cette fonctionnalité n'a pas pu être confirmée sur cet appareil.",
    "devicecap.config_invalid": "Cette fonctionnalité est mal configurée.",
  },
  es: {
    "devicecap.copy.copied": "Copiado al portapapeles.",
    "devicecap.copy.invalid": "No hay contenido válido para copiar aquí.",
    "devicecap.copy.unsupported": "Copiar al portapapeles no está disponible aquí.",
    "devicecap.copy.failed": "No se pudo copiar al portapapeles. Intente de nuevo.",
    "devicecap.copy.disabled": "Las funciones de copiar y pegar están desactivadas ahora.",
    "devicecap.paste.ok": "Texto pegado verificado. Revíselo antes de guardar.",
    "devicecap.paste.empty": "El portapapeles está vacío o no se pudo pegar nada.",
    "devicecap.paste.rejected": "El texto pegado no coincide con el formato requerido.",
    "devicecap.paste.refused": "Pulse usted Pegar para pegar desde el portapapeles.",
    "devicecap.paste.failed": "No se pudo leer el portapapeles. Escriba el valor manualmente.",
    "devicecap.permission.granted": "Permiso concedido.",
    "devicecap.permission.denied": "Permiso denegado. Puede cambiarlo en ajustes.",
    "devicecap.permission.undetermined": "Permiso aún no solicitado.",
    "devicecap.permission.restricted": "Permiso restringido en este dispositivo.",
    "devicecap.permission.unknown": "No se pudo confirmar el estado del permiso.",
    "devicecap.capability.available": "Esta función indicó que está disponible.",
    "devicecap.capability.unavailable": "Esta función indicó que no está disponible.",
    "devicecap.capability.unknown": "No se pudo confirmar esta función en este dispositivo.",
    "devicecap.config_invalid": "Esta función está mal configurada.",
  },
});

export function deviceCapMessage(locale: DeviceCapabilitiesLocale, key: DeviceCapMessageKey): string {
  const table = Object.prototype.hasOwnProperty.call(DEVICE_CAPABILITIES_MESSAGES, locale) ? DEVICE_CAPABILITIES_MESSAGES[locale] : DEVICE_CAPABILITIES_MESSAGES.en;
  return table[key];
}
