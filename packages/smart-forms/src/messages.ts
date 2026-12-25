import { isSmartFormsError, type SmartFormsMessageKey } from "./errors";
import type { SmartFormsLocale } from "./types";

export const SMART_FORMS_LOCALES: readonly SmartFormsLocale[] = ["ar", "en", "fr", "es"];

export const SMART_FORMS_MESSAGE_KEYS: readonly SmartFormsMessageKey[] = [
  "smartforms.saved", "smartforms.unchanged", "smartforms.scheduled", "smartforms.disabled",
  "smartforms.refused.online_only", "smartforms.refused.class_not_draft",
  "smartforms.vault_unencrypted", "smartforms.vault_unreadable", "smartforms.store_failed",
  "smartforms.conflict_parked", "smartforms.review_required", "smartforms.validation_failed",
  "smartforms.invalid_value", "smartforms.draft_too_large", "smartforms.invalid_mask",
  "smartforms.config_invalid", "smartforms.owner_required",
];

export const SMART_FORMS_STRING_REVIEW_STATUS: Record<SmartFormsLocale, "DRAFT" | "MACHINE_DRAFT"> = {
  ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT",
};

export const SMART_FORMS_MESSAGES: Readonly<Record<SmartFormsLocale, Readonly<Record<SmartFormsMessageKey, string>>>> = Object.freeze({
  en: {
    "smartforms.saved": "Draft saved on this device only. It is not sent until you review and submit it.",
    "smartforms.unchanged": "No new draft changes to save.",
    "smartforms.scheduled": "Draft changes will be saved shortly.",
    "smartforms.disabled": "Draft autosave is switched off right now. Nothing new was saved and nothing already saved was removed.",
    "smartforms.refused.online_only": "This action needs an internet connection and cannot be saved offline.",
    "smartforms.refused.class_not_draft": "This action is saved through its own queue, not as a form draft.",
    "smartforms.vault_unencrypted": "Secure encrypted storage is not available on this device. The draft was not saved.",
    "smartforms.vault_unreadable": "The saved draft cannot be opened right now and was left untouched. Try again when secure storage is unlocked.",
    "smartforms.store_failed": "The draft could not be saved on this device. Your changes stay on screen.",
    "smartforms.conflict_parked": "This draft changed in another place. Review both versions and choose before saving.",
    "smartforms.review_required": "Review the draft and confirm yourself before submitting or discarding it.",
    "smartforms.validation_failed": "Some fields need attention before you submit. Your draft can still be saved on this device.",
    "smartforms.invalid_value": "One of the values cannot be saved in a draft.",
    "smartforms.draft_too_large": "This draft is too large to save on this device. Remove some text and try again.",
    "smartforms.invalid_mask": "The field format is not available. Enter the value directly.",
    "smartforms.config_invalid": "The form is not set up correctly and cannot save drafts.",
    "smartforms.owner_required": "Sign in is required to keep drafts separate between people.",
  },
  ar: {
    "smartforms.saved": "حُفظت المسودة على هذا الجهاز فقط ولا تُرسل حتى تراجعها وترسلها بنفسك.",
    "smartforms.unchanged": "لا توجد تعديلات جديدة على المسودة لحفظها.",
    "smartforms.scheduled": "ستُحفظ تعديلات المسودة بعد قليل.",
    "smartforms.disabled": "حفظ المسودات التلقائي متوقف الآن. لم يُحفظ شيء جديد ولم يُحذف ما حُفظ سابقا.",
    "smartforms.refused.online_only": "هذا الإجراء يحتاج إلى اتصال بالإنترنت ولا يمكن حفظه دون اتصال.",
    "smartforms.refused.class_not_draft": "يُحفظ هذا الإجراء عبر قائمة الإرسال الخاصة به وليس كمسودة نموذج.",
    "smartforms.vault_unencrypted": "التخزين المشفر الآمن غير متاح على هذا الجهاز. لم تُحفظ المسودة.",
    "smartforms.vault_unreadable": "تعذر فتح المسودة المحفوظة الآن وتُركت دون تغيير. حاول بعد فتح قفل التخزين الآمن.",
    "smartforms.store_failed": "تعذر حفظ المسودة على هذا الجهاز. تعديلاتك ما زالت ظاهرة.",
    "smartforms.conflict_parked": "تغيّرت هذه المسودة في مكان آخر. راجع النسختين واختر قبل الحفظ.",
    "smartforms.review_required": "راجع المسودة وأكد بنفسك قبل إرسالها أو حذفها.",
    "smartforms.validation_failed": "بعض الحقول تحتاج إلى تصحيح قبل الإرسال. ما زال بإمكانك حفظ المسودة على الجهاز.",
    "smartforms.invalid_value": "إحدى القيم لا يمكن حفظها في المسودة.",
    "smartforms.draft_too_large": "المسودة كبيرة جدا للحفظ على هذا الجهاز. احذف بعض النص وحاول مرة أخرى.",
    "smartforms.invalid_mask": "تنسيق الحقل غير متاح. أدخل القيمة مباشرة.",
    "smartforms.config_invalid": "إعداد النموذج غير صحيح ولا يمكن حفظ المسودات.",
    "smartforms.owner_required": "تسجيل الدخول مطلوب لفصل مسودات المستخدمين عن بعضها.",
  },
  fr: {
    "smartforms.saved": "Brouillon enregistré uniquement sur cet appareil. Il n'est envoyé qu'après votre relecture et envoi.",
    "smartforms.unchanged": "Aucune nouvelle modification du brouillon à enregistrer.",
    "smartforms.scheduled": "Les modifications du brouillon seront enregistrées sous peu.",
    "smartforms.disabled": "L'enregistrement automatique est désactivé. Rien de nouveau n'a été enregistré et rien de déjà enregistré n'a été supprimé.",
    "smartforms.refused.online_only": "Cette action nécessite une connexion Internet et ne peut pas être enregistrée hors ligne.",
    "smartforms.refused.class_not_draft": "Cette action est enregistrée via sa file d'envoi, pas comme brouillon de formulaire.",
    "smartforms.vault_unencrypted": "Le stockage chiffré sécurisé n'est pas disponible sur cet appareil. Le brouillon n'a pas été enregistré.",
    "smartforms.vault_unreadable": "Le brouillon enregistré ne peut pas être ouvert et n'a pas été modifié. Réessayez après le déverrouillage du stockage.",
    "smartforms.store_failed": "Le brouillon n'a pas pu être enregistré sur cet appareil. Vos modifications restent affichées.",
    "smartforms.conflict_parked": "Ce brouillon a été modifié ailleurs. Comparez les versions et choisissez avant d'enregistrer.",
    "smartforms.review_required": "Relisez le brouillon et confirmez vous-même avant de l'envoyer ou de le supprimer.",
    "smartforms.validation_failed": "Certains champs doivent être corrigés avant l'envoi. Le brouillon peut toujours être enregistré sur l'appareil.",
    "smartforms.invalid_value": "Une des valeurs ne peut pas être enregistrée dans le brouillon.",
    "smartforms.draft_too_large": "Ce brouillon est trop volumineux pour cet appareil. Retirez du texte puis réessayez.",
    "smartforms.invalid_mask": "Le format du champ n'est pas disponible. Saisissez la valeur directement.",
    "smartforms.config_invalid": "Le formulaire est mal configuré et ne peut pas enregistrer de brouillons.",
    "smartforms.owner_required": "La connexion est requise pour séparer les brouillons des utilisateurs.",
  },
  es: {
    "smartforms.saved": "Borrador guardado solo en este dispositivo. No se envía hasta que usted lo revise y envíe.",
    "smartforms.unchanged": "No hay cambios nuevos del borrador que guardar.",
    "smartforms.scheduled": "Los cambios del borrador se guardarán en breve.",
    "smartforms.disabled": "El guardado automático está desactivado. No se guardó nada nuevo y no se eliminó nada ya guardado.",
    "smartforms.refused.online_only": "Esta acción necesita conexión a Internet y no se puede guardar sin conexión.",
    "smartforms.refused.class_not_draft": "Esta acción se guarda en su propia cola de envío, no como borrador de formulario.",
    "smartforms.vault_unencrypted": "El almacenamiento cifrado seguro no está disponible en este dispositivo. No se guardó el borrador.",
    "smartforms.vault_unreadable": "No se puede abrir el borrador guardado y no se modificó. Intente de nuevo tras desbloquear el almacenamiento.",
    "smartforms.store_failed": "No se pudo guardar el borrador en este dispositivo. Sus cambios siguen en pantalla.",
    "smartforms.conflict_parked": "Este borrador cambió en otro lugar. Revise ambas versiones y elija antes de guardar.",
    "smartforms.review_required": "Revise el borrador y confirme usted antes de enviarlo o descartarlo.",
    "smartforms.validation_failed": "Algunos campos requieren corrección antes de enviar. El borrador aún puede guardarse en el dispositivo.",
    "smartforms.invalid_value": "Uno de los valores no se puede guardar en el borrador.",
    "smartforms.draft_too_large": "Este borrador es demasiado grande para guardarlo en el dispositivo. Quite texto e intente de nuevo.",
    "smartforms.invalid_mask": "El formato del campo no está disponible. Introduzca el valor directamente.",
    "smartforms.config_invalid": "El formulario está mal configurado y no puede guardar borradores.",
    "smartforms.owner_required": "Inicie sesión para mantener separados los borradores de cada persona.",
  },
});

export function smartFormsMessage(locale: SmartFormsLocale, key: SmartFormsMessageKey): string {
  const table = Object.prototype.hasOwnProperty.call(SMART_FORMS_MESSAGES, locale) ? SMART_FORMS_MESSAGES[locale] : SMART_FORMS_MESSAGES.en;
  return table[key];
}

export function smartFormsErrorMessage(error: unknown, locale: SmartFormsLocale): string {
  if (isSmartFormsError(error)) return smartFormsMessage(locale, error.messageKey);
  return smartFormsMessage(locale, "smartforms.store_failed");
}
