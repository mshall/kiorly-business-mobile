import type { NotificationMessageKey } from "./errors";
import type { NotificationLocale } from "./types";

export const NOTIFICATION_LOCALES: readonly NotificationLocale[] = ["ar", "en", "fr", "es"];

export const NOTIFICATION_MESSAGE_KEYS: readonly NotificationMessageKey[] = [
  "notif.payload.ok", "notif.payload.invalid_category", "notif.payload.unexpected_field", "notif.payload.invalid_reference",
  "notif.payload.invalid_actions", "notif.payload.invalid_link", "notif.tap.route_ready", "notif.tap.ack_ready",
  "notif.tap.refused", "notif.ack.sent", "notif.ack.duplicate", "notif.ack.failed", "notif.disabled", "notif.config_invalid",
  "quiet.general.title", "quiet.general.body", "quiet.reminder.title", "quiet.reminder.body", "quiet.security.title", "quiet.security.body",
  "label.action.open", "label.action.acknowledge",
];

export const NOTIFICATION_STRING_REVIEW_STATUS: Record<NotificationLocale, "DRAFT" | "MACHINE_DRAFT"> = {
  ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT",
};

export const NOTIFICATION_MESSAGES: Readonly<Record<NotificationLocale, Readonly<Record<NotificationMessageKey, string>>>> = Object.freeze({
  en: {
    "notif.payload.ok": "Notification payload is ready.",
    "notif.payload.invalid_category": "This notification category is not supported.",
    "notif.payload.unexpected_field": "This notification has unsupported details and cannot be shown.",
    "notif.payload.invalid_reference": "The notification reference is invalid.",
    "notif.payload.invalid_actions": "One of the notification actions is not allowed here.",
    "notif.payload.invalid_link": "The notification link could not be built safely.",
    "notif.tap.route_ready": "Opening the linked screen.",
    "notif.tap.ack_ready": "Acknowledgement is ready to send.",
    "notif.tap.refused": "This notification action cannot be handled.",
    "notif.ack.sent": "Acknowledged.",
    "notif.ack.duplicate": "Already acknowledged.",
    "notif.ack.failed": "Could not record the acknowledgement. Try again.",
    "notif.disabled": "Notification actions are switched off right now.",
    "notif.config_invalid": "Notification settings are invalid.",
    "quiet.general.title": "Kiorly update",
    "quiet.general.body": "Open the app to view the latest details.",
    "quiet.reminder.title": "Reminder",
    "quiet.reminder.body": "You have a scheduled item. Open the app for details.",
    "quiet.security.title": "Security notice",
    "quiet.security.body": "Open the app to review your account activity.",
    "label.action.open": "Open",
    "label.action.acknowledge": "Acknowledge",
  },
  ar: {
    "notif.payload.ok": "بيانات الإشعار جاهزة.",
    "notif.payload.invalid_category": "فئة الإشعار هذه غير مدعومة.",
    "notif.payload.unexpected_field": "يحتوي الإشعار على تفاصيل غير مدعومة ولا يمكن عرضه.",
    "notif.payload.invalid_reference": "مرجع الإشعار غير صالح.",
    "notif.payload.invalid_actions": "أحد إجراءات الإشعار غير مسموح به هنا.",
    "notif.payload.invalid_link": "تعذر إنشاء رابط الإشعار بأمان.",
    "notif.tap.route_ready": "جار فتح الشاشة المرتبطة.",
    "notif.tap.ack_ready": "تأكيد الاستلام جاهز للإرسال.",
    "notif.tap.refused": "لا يمكن تنفيذ إجراء هذا الإشعار.",
    "notif.ack.sent": "تم تأكيد الاستلام.",
    "notif.ack.duplicate": "تم تأكيد الاستلام مسبقا.",
    "notif.ack.failed": "تعذر تسجيل تأكيد الاستلام. حاول مرة أخرى.",
    "notif.disabled": "إجراءات الإشعارات متوقفة الآن.",
    "notif.config_invalid": "إعدادات الإشعارات غير صالحة.",
    "quiet.general.title": "تحديث من كيورلي",
    "quiet.general.body": "افتح التطبيق لعرض أحدث التفاصيل.",
    "quiet.reminder.title": "تذكير",
    "quiet.reminder.body": "لديك عنصر مجدول. افتح التطبيق للتفاصيل.",
    "quiet.security.title": "تنبيه أمني",
    "quiet.security.body": "افتح التطبيق لمراجعة نشاط حسابك.",
    "label.action.open": "فتح",
    "label.action.acknowledge": "تأكيد",
  },
  fr: {
    "notif.payload.ok": "La notification est prête.",
    "notif.payload.invalid_category": "Cette catégorie de notification n'est pas prise en charge.",
    "notif.payload.unexpected_field": "Cette notification contient des détails non pris en charge et ne peut pas être affichée.",
    "notif.payload.invalid_reference": "La référence de la notification est invalide.",
    "notif.payload.invalid_actions": "Une des actions de notification n'est pas autorisée ici.",
    "notif.payload.invalid_link": "Le lien de notification n'a pas pu être créé en toute sécurité.",
    "notif.tap.route_ready": "Ouverture de l'écran lié.",
    "notif.tap.ack_ready": "L'accusé de réception est prêt à être envoyé.",
    "notif.tap.refused": "Cette action de notification ne peut pas être traitée.",
    "notif.ack.sent": "Accusé de réception envoyé.",
    "notif.ack.duplicate": "Déjà confirmé.",
    "notif.ack.failed": "Impossible d'enregistrer l'accusé de réception. Réessayez.",
    "notif.disabled": "Les actions de notification sont désactivées pour le moment.",
    "notif.config_invalid": "La configuration des notifications est invalide.",
    "quiet.general.title": "Mise à jour Kiorly",
    "quiet.general.body": "Ouvrez l'application pour voir les derniers détails.",
    "quiet.reminder.title": "Rappel",
    "quiet.reminder.body": "Vous avez un élément programmé. Ouvrez l'application pour les détails.",
    "quiet.security.title": "Avis de sécurité",
    "quiet.security.body": "Ouvrez l'application pour vérifier l'activité de votre compte.",
    "label.action.open": "Ouvrir",
    "label.action.acknowledge": "Confirmer",
  },
  es: {
    "notif.payload.ok": "La notificación está lista.",
    "notif.payload.invalid_category": "Esta categoría de notificación no es compatible.",
    "notif.payload.unexpected_field": "Esta notificación tiene detalles no compatibles y no se puede mostrar.",
    "notif.payload.invalid_reference": "La referencia de la notificación no es válida.",
    "notif.payload.invalid_actions": "Una de las acciones de la notificación no está permitida aquí.",
    "notif.payload.invalid_link": "No se pudo crear el enlace de notificación de forma segura.",
    "notif.tap.route_ready": "Abriendo la pantalla vinculada.",
    "notif.tap.ack_ready": "La confirmación está lista para enviar.",
    "notif.tap.refused": "Esta acción de notificación no se puede procesar.",
    "notif.ack.sent": "Confirmado.",
    "notif.ack.duplicate": "Ya confirmado.",
    "notif.ack.failed": "No se pudo registrar la confirmación. Inténtelo de nuevo.",
    "notif.disabled": "Las acciones de notificación están desactivadas ahora.",
    "notif.config_invalid": "La configuración de notificaciones no es válida.",
    "quiet.general.title": "Actualización de Kiorly",
    "quiet.general.body": "Abra la aplicación para ver los últimos detalles.",
    "quiet.reminder.title": "Recordatorio",
    "quiet.reminder.body": "Tiene un elemento programado. Abra la aplicación para ver los detalles.",
    "quiet.security.title": "Aviso de seguridad",
    "quiet.security.body": "Abra la aplicación para revisar la actividad de su cuenta.",
    "label.action.open": "Abrir",
    "label.action.acknowledge": "Confirmar",
  },
});

export function notificationMessage(locale: NotificationLocale, key: NotificationMessageKey): string {
  const table = Object.prototype.hasOwnProperty.call(NOTIFICATION_MESSAGES, locale) ? NOTIFICATION_MESSAGES[locale] : NOTIFICATION_MESSAGES.en;
  return table[key];
}

export function notificationActionLabel(locale: NotificationLocale, actionId: string): string | undefined {
  if (actionId === "open") return notificationMessage(locale, "label.action.open");
  if (actionId === "acknowledge") return notificationMessage(locale, "label.action.acknowledge");
  return undefined;
}
