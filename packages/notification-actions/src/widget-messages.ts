import { NOTIFICATION_LOCALES } from "./messages";
import type { NotificationLocale } from "./types";

export const WIDGET_MESSAGE_KEYS = [
  "widget.open_app.title",
  "widget.open_app.body",
  "widget.general_update.title",
  "widget.general_update.body",
  "widget.general_reminder.title",
  "widget.general_reminder.body",
  "widget.shortcut.open",
  "widget.error.unexpected_field",
  "widget.error.invalid_surface",
  "widget.error.invalid_kind",
  "widget.error.invalid_reference",
  "widget.error.invalid_locale",
  "widget.error.invalid_link",
  "widget.error.disabled",
] as const;
export type WidgetMessageKey = (typeof WIDGET_MESSAGE_KEYS)[number];

export const WIDGET_STRING_REVIEW_STATUS = "MACHINE_DRAFT" as const;

type WidgetMessageTable = Readonly<Record<NotificationLocale, Readonly<Record<WidgetMessageKey, string>>>>;

export const WIDGET_MESSAGES: WidgetMessageTable = Object.freeze({
  en: Object.freeze({
    "widget.open_app.title": "Kiorly",
    "widget.open_app.body": "Open the app to view details.",
    "widget.general_update.title": "Kiorly update",
    "widget.general_update.body": "Open the app to view the latest details.",
    "widget.general_reminder.title": "Reminder",
    "widget.general_reminder.body": "You have a scheduled item. Open the app for details.",
    "widget.shortcut.open": "Open Kiorly",
    "widget.error.unexpected_field": "Only approved summary fields can appear on a widget or shortcut.",
    "widget.error.invalid_surface": "This widget surface is not supported.",
    "widget.error.invalid_kind": "This widget summary kind is not supported.",
    "widget.error.invalid_reference": "The widget reference is invalid.",
    "widget.error.invalid_locale": "The widget language is not supported.",
    "widget.error.invalid_link": "The widget link could not be built safely.",
    "widget.error.disabled": "Widgets are switched off right now.",
  }),
  ar: Object.freeze({
    "widget.open_app.title": "كيورلي",
    "widget.open_app.body": "افتح التطبيق لعرض التفاصيل.",
    "widget.general_update.title": "تحديث من كيورلي",
    "widget.general_update.body": "افتح التطبيق لعرض آخر التفاصيل.",
    "widget.general_reminder.title": "تذكير",
    "widget.general_reminder.body": "لديك عنصر مجدول. افتح التطبيق لعرض التفاصيل.",
    "widget.shortcut.open": "افتح كيورلي",
    "widget.error.unexpected_field": "لا يظهر على الويدجت أو الاختصار سوى الحقول المعتمدة.",
    "widget.error.invalid_surface": "سطح الويدجت غير مدعوم.",
    "widget.error.invalid_kind": "نوع الملخص غير مدعوم.",
    "widget.error.invalid_reference": "مرجع الويدجت غير صالح.",
    "widget.error.invalid_locale": "لغة الويدجت غير مدعومة.",
    "widget.error.invalid_link": "تعذر إنشاء رابط الويدجت بأمان.",
    "widget.error.disabled": "الويدجت متوقف حالياً.",
  }),
  fr: Object.freeze({
    "widget.open_app.title": "Kiorly",
    "widget.open_app.body": "Ouvrez l'application pour voir les détails.",
    "widget.general_update.title": "Mise à jour Kiorly",
    "widget.general_update.body": "Ouvrez l'application pour voir les dernières informations.",
    "widget.general_reminder.title": "Rappel",
    "widget.general_reminder.body": "Vous avez un élément programmé. Ouvrez l'application pour les détails.",
    "widget.shortcut.open": "Ouvrir Kiorly",
    "widget.error.unexpected_field": "Seuls les champs résumé approuvés peuvent apparaître sur un widget.",
    "widget.error.invalid_surface": "Cette surface de widget n'est pas prise en charge.",
    "widget.error.invalid_kind": "Ce type de résumé de widget n'est pas pris en charge.",
    "widget.error.invalid_reference": "La référence du widget est invalide.",
    "widget.error.invalid_locale": "La langue du widget n'est pas prise en charge.",
    "widget.error.invalid_link": "Le lien du widget n'a pas pu être créé en toute sécurité.",
    "widget.error.disabled": "Les widgets sont désactivés actuellement.",
  }),
  es: Object.freeze({
    "widget.open_app.title": "Kiorly",
    "widget.open_app.body": "Abre la aplicación para ver los detalles.",
    "widget.general_update.title": "Actualización de Kiorly",
    "widget.general_update.body": "Abre la aplicación para ver los últimos detalles.",
    "widget.general_reminder.title": "Recordatorio",
    "widget.general_reminder.body": "Tienes un elemento programado. Abre la aplicación para ver los detalles.",
    "widget.shortcut.open": "Abrir Kiorly",
    "widget.error.unexpected_field": "Solo los campos de resumen aprobados pueden aparecer en un widget.",
    "widget.error.invalid_surface": "Esta superficie de widget no es compatible.",
    "widget.error.invalid_kind": "Este tipo de resumen de widget no es compatible.",
    "widget.error.invalid_reference": "La referencia del widget no es válida.",
    "widget.error.invalid_locale": "El idioma del widget no es compatible.",
    "widget.error.invalid_link": "No se pudo crear el enlace del widget de forma segura.",
    "widget.error.disabled": "Los widgets están desactivados ahora mismo.",
  }),
});

export function widgetMessage(locale: NotificationLocale, key: WidgetMessageKey): string {
  const table = WIDGET_MESSAGES[locale] ?? WIDGET_MESSAGES.en;
  return table[key] ?? WIDGET_MESSAGES.en[key];
}

export { NOTIFICATION_LOCALES as WIDGET_LOCALES };
