import { isOfflineError, type OfflineMessageKey } from "./errors";
import type { OfflineLocale } from "./types";

export const OFFLINE_LOCALES: readonly OfflineLocale[] = ["ar", "en", "fr", "es"];
export const OFFLINE_MESSAGE_KEYS: readonly OfflineMessageKey[] = [
  "offline.refused.online_only", "offline.refused.class_unknown", "offline.refused.not_queueable", "offline.refused.precondition_required", "offline.refused.review_required",
  "offline.store_unavailable", "offline.vault_unencrypted", "offline.disabled", "offline.draft_not_found", "offline.draft_locked", "offline.queued", "offline.conflict_parked",
  "offline.cash.tender_online_only", "offline.cash.cashier_unauthorized", "offline.cash.item_not_offlineable", "offline.cash.tender_mismatch",
];

/** UI-safe text: no record content, no technical detail. Cash keys added in 0.2.0 are MACHINE_DRAFT (never human review). Clinical and legal wording review is a human step (UNVERIFIED until a reviewer signs off). */
export const OFFLINE_MESSAGES: Readonly<Record<OfflineLocale, Readonly<Record<OfflineMessageKey, string>>>> = Object.freeze({
  en: {
    "offline.refused.online_only": "This action needs an internet connection. Connect and try again.",
    "offline.refused.class_unknown": "This action cannot be saved offline.",
    "offline.refused.not_queueable": "This action cannot be saved offline.",
    "offline.refused.precondition_required": "This change cannot be saved offline without its starting version. Open the record again.",
    "offline.refused.review_required": "Review and submit this draft before it is sent.",
    "offline.store_unavailable": "Offline storage is not available right now. Nothing was saved.",
    "offline.vault_unencrypted": "Secure storage is not available on this device. Nothing was saved offline.",
    "offline.disabled": "Offline saving is switched off. Connect to the internet to continue.",
    "offline.draft_not_found": "This draft is no longer on this device.",
    "offline.draft_locked": "This draft was already submitted and is waiting to be sent.",
    "offline.queued": "Saved on this device. It will be sent when you are back online.",
    "offline.conflict_parked": "This record changed on the server. Review both versions before deciding.",
    "offline.cash.tender_online_only": "Only cash already received can be recorded offline. Card or wallet payments need an internet connection.",
    "offline.cash.cashier_unauthorized": "Your session or shift does not allow recording offline cash here.",
    "offline.cash.item_not_offlineable": "One or more items cannot be recorded offline. Connect to the internet to continue.",
    "offline.cash.tender_mismatch": "The cash amount or item quantities do not match. Check the amounts before trying again.",
  },
  ar: {
    "offline.refused.online_only": "هذا الإجراء يحتاج إلى اتصال بالإنترنت. اتصل ثم حاول مرة أخرى.",
    "offline.refused.class_unknown": "لا يمكن حفظ هذا الإجراء دون اتصال.",
    "offline.refused.not_queueable": "لا يمكن حفظ هذا الإجراء دون اتصال.",
    "offline.refused.precondition_required": "لا يمكن حفظ هذا التعديل دون اتصال بدون نسخته الأصلية. افتح السجل من جديد.",
    "offline.refused.review_required": "راجع هذه المسودة ثم اضغط إرسال بنفسك.",
    "offline.store_unavailable": "التخزين دون اتصال غير متاح الآن. لم يتم حفظ شيء.",
    "offline.vault_unencrypted": "التخزين الآمن غير متاح على هذا الجهاز. لم يتم الحفظ دون اتصال.",
    "offline.disabled": "الحفظ دون اتصال متوقف. اتصل بالإنترنت للمتابعة.",
    "offline.draft_not_found": "هذه المسودة لم تعد موجودة على هذا الجهاز.",
    "offline.draft_locked": "تم إرسال هذه المسودة بالفعل وهي بانتظار الإرسال.",
    "offline.queued": "تم الحفظ على هذا الجهاز وسيُرسل عند عودة الاتصال.",
    "offline.conflict_parked": "تغيّر هذا السجل على الخادم. راجع النسختين قبل أن تقرر.",
    "offline.cash.tender_online_only": "يمكن تسجيل النقد المستلم فعلياً فقط دون اتصال. أما الدفع بالبطاقة أو المحفظة فيتطلب اتصالاً بالإنترنت.",
    "offline.cash.cashier_unauthorized": "جلستك أو ورديتك لا تسمح بتسجيل النقد دون اتصال هنا.",
    "offline.cash.item_not_offlineable": "لا يمكن تسجيل بعض الأصناف دون اتصال. اتصل بالإنترنت للمتابعة.",
    "offline.cash.tender_mismatch": "مبلغ النقد أو كميات الأصناف غير متطابقة. راجع المبالغ قبل المحاولة مرة أخرى.",
  },
  fr: {
    "offline.refused.online_only": "Cette action nécessite une connexion Internet. Connectez-vous et réessayez.",
    "offline.refused.class_unknown": "Cette action ne peut pas être enregistrée hors ligne.",
    "offline.refused.not_queueable": "Cette action ne peut pas être enregistrée hors ligne.",
    "offline.refused.precondition_required": "Cette modification ne peut pas être enregistrée hors ligne sans sa version de départ. Rouvrez le dossier.",
    "offline.refused.review_required": "Relisez et soumettez ce brouillon avant son envoi.",
    "offline.store_unavailable": "Le stockage hors ligne n'est pas disponible pour le moment. Rien n'a été enregistré.",
    "offline.vault_unencrypted": "Le stockage sécurisé n'est pas disponible sur cet appareil. Rien n'a été enregistré hors ligne.",
    "offline.disabled": "L'enregistrement hors ligne est désactivé. Connectez-vous à Internet pour continuer.",
    "offline.draft_not_found": "Ce brouillon n'est plus sur cet appareil.",
    "offline.draft_locked": "Ce brouillon a déjà été soumis et attend d'être envoyé.",
    "offline.queued": "Enregistré sur cet appareil. Il sera envoyé dès le retour de la connexion.",
    "offline.conflict_parked": "Ce dossier a changé sur le serveur. Comparez les deux versions avant de décider.",
    "offline.cash.tender_online_only": "Seul l'argent liquide déjà reçu peut être enregistré hors ligne. Les paiements par carte ou portefeuille exigent une connexion.",
    "offline.cash.cashier_unauthorized": "Votre session ou votre équipe ne permet pas d'enregistrer de l'argent hors ligne ici.",
    "offline.cash.item_not_offlineable": "Certains articles ne peuvent pas être enregistrés hors ligne. Connectez-vous pour continuer.",
    "offline.cash.tender_mismatch": "Le montant en espèces ou les quantités ne correspondent pas. Vérifiez les montants avant de réessayer.",
  },
  es: {
    "offline.refused.online_only": "Esta acción necesita conexión a Internet. Conéctese e inténtelo de nuevo.",
    "offline.refused.class_unknown": "Esta acción no se puede guardar sin conexión.",
    "offline.refused.not_queueable": "Esta acción no se puede guardar sin conexión.",
    "offline.refused.precondition_required": "Este cambio no se puede guardar sin conexión sin su versión de partida. Abra el registro de nuevo.",
    "offline.refused.review_required": "Revise y envíe este borrador antes de que se envíe.",
    "offline.store_unavailable": "El almacenamiento sin conexión no está disponible ahora. No se guardó nada.",
    "offline.vault_unencrypted": "El almacenamiento seguro no está disponible en este dispositivo. No se guardó nada sin conexión.",
    "offline.disabled": "El guardado sin conexión está desactivado. Conéctese a Internet para continuar.",
    "offline.draft_not_found": "Este borrador ya no está en este dispositivo.",
    "offline.draft_locked": "Este borrador ya se envió y está esperando a enviarse.",
    "offline.queued": "Guardado en este dispositivo. Se enviará cuando vuelva la conexión.",
    "offline.conflict_parked": "Este registro cambió en el servidor. Revise ambas versiones antes de decidir.",
    "offline.cash.tender_online_only": "Solo se puede registrar en efectivo ya recibido sin conexión. Los pagos con tarjeta o billetera requieren conexión.",
    "offline.cash.cashier_unauthorized": "Su sesión o turno no permite registrar efectivo sin conexión aquí.",
    "offline.cash.item_not_offlineable": "Algunos artículos no se pueden registrar sin conexión. Conéctese a Internet para continuar.",
    "offline.cash.tender_mismatch": "El importe en efectivo o las cantidades no coinciden. Revise los importes antes de volver a intentarlo.",
  },
});

export const isRtlLocale = (l: OfflineLocale) => l === "ar";

/** Text for a key or a typed error. An unknown locale falls back to English (never to an empty string). */
export function offlineMessage(keyOrError: OfflineMessageKey | unknown, locale: OfflineLocale | string = "en"): string {
  const key = typeof keyOrError === "string" ? keyOrError : isOfflineError(keyOrError) ? keyOrError.messageKey : undefined;
  const table = (OFFLINE_MESSAGES as Record<string, Record<string, string>>)[locale] ?? OFFLINE_MESSAGES.en;
  return (key && (table[key] ?? OFFLINE_MESSAGES.en[key as OfflineMessageKey])) || OFFLINE_MESSAGES.en["offline.store_unavailable"];
}
