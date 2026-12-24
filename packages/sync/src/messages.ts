import type { SyncLocale } from "./types";

export const SYNC_LOCALES: readonly SyncLocale[] = ["ar", "en", "fr", "es"];
export type SyncMessageKey =
  | "sync.state.idle"
  | "sync.state.draining"
  | "sync.state.waiting_for_network"
  | "sync.state.backing_off"
  | "sync.state.needs_sign_in"
  | "sync.state.disabled"
  | "sync.state.error"
  | "sync.pending"
  | "sync.conflict_parked"
  | "sync.failed_needs_attention";
export const SYNC_MESSAGE_KEYS: readonly SyncMessageKey[] = [
  "sync.state.idle",
  "sync.state.draining",
  "sync.state.waiting_for_network",
  "sync.state.backing_off",
  "sync.state.needs_sign_in",
  "sync.state.disabled",
  "sync.state.error",
  "sync.pending",
  "sync.conflict_parked",
  "sync.failed_needs_attention",
];

/** UI-safe text: no record content, no technical detail. Clinical and legal wording review is a human step (UNVERIFIED until a reviewer signs off). */
export const SYNC_MESSAGES: Readonly<Record<SyncLocale, Readonly<Record<SyncMessageKey, string>>>> = Object.freeze({
  en: {
    "sync.state.idle": "Everything is sent.",
    "sync.state.draining": "Sending your saved changes.",
    "sync.state.waiting_for_network": "Waiting for an internet connection. Your changes are saved on this device.",
    "sync.state.backing_off": "Could not reach the server. Trying again shortly.",
    "sync.state.needs_sign_in": "Sign in again to send your saved changes.",
    "sync.state.disabled": "Automatic sending is switched off. Your changes stay saved on this device.",
    "sync.state.error": "Sending stopped because of an error. Your changes are still saved.",
    "sync.pending": "Some changes are waiting to be sent.",
    "sync.conflict_parked": "A record changed on the server. Review both versions before deciding.",
    "sync.failed_needs_attention": "A change could not be sent. Review it to retry or remove it.",
  },
  ar: {
    "sync.state.idle": "تم إرسال كل شيء.",
    "sync.state.draining": "جارٍ إرسال تغييراتك المحفوظة.",
    "sync.state.waiting_for_network": "بانتظار الاتصال بالإنترنت. تغييراتك محفوظة على هذا الجهاز.",
    "sync.state.backing_off": "تعذّر الوصول إلى الخادم. ستُعاد المحاولة بعد قليل.",
    "sync.state.needs_sign_in": "سجّل الدخول مرة أخرى لإرسال تغييراتك المحفوظة.",
    "sync.state.disabled": "الإرسال التلقائي متوقف. تبقى تغييراتك محفوظة على هذا الجهاز.",
    "sync.state.error": "توقف الإرسال بسبب خطأ. ما زالت تغييراتك محفوظة.",
    "sync.pending": "بعض التغييرات بانتظار الإرسال.",
    "sync.conflict_parked": "تغيّر سجل على الخادم. راجع النسختين قبل أن تقرر.",
    "sync.failed_needs_attention": "تعذّر إرسال تغيير. راجعه لإعادة المحاولة أو حذفه.",
  },
  fr: {
    "sync.state.idle": "Tout est envoyé.",
    "sync.state.draining": "Envoi de vos modifications enregistrées.",
    "sync.state.waiting_for_network": "En attente d'une connexion Internet. Vos modifications sont enregistrées sur cet appareil.",
    "sync.state.backing_off": "Le serveur est injoignable. Nouvelle tentative dans un instant.",
    "sync.state.needs_sign_in": "Reconnectez-vous pour envoyer vos modifications enregistrées.",
    "sync.state.disabled": "L'envoi automatique est désactivé. Vos modifications restent enregistrées sur cet appareil.",
    "sync.state.error": "L'envoi s'est arrêté à cause d'une erreur. Vos modifications sont toujours enregistrées.",
    "sync.pending": "Certaines modifications attendent d'être envoyées.",
    "sync.conflict_parked": "Un dossier a changé sur le serveur. Comparez les deux versions avant de décider.",
    "sync.failed_needs_attention": "Une modification n'a pas pu être envoyée. Examinez-la pour réessayer ou la supprimer.",
  },
  es: {
    "sync.state.idle": "Todo está enviado.",
    "sync.state.draining": "Enviando sus cambios guardados.",
    "sync.state.waiting_for_network": "Esperando conexión a Internet. Sus cambios están guardados en este dispositivo.",
    "sync.state.backing_off": "No se pudo contactar con el servidor. Se reintentará en breve.",
    "sync.state.needs_sign_in": "Inicie sesión de nuevo para enviar sus cambios guardados.",
    "sync.state.disabled": "El envío automático está desactivado. Sus cambios siguen guardados en este dispositivo.",
    "sync.state.error": "El envío se detuvo por un error. Sus cambios siguen guardados.",
    "sync.pending": "Algunos cambios esperan a enviarse.",
    "sync.conflict_parked": "Un registro cambió en el servidor. Revise ambas versiones antes de decidir.",
    "sync.failed_needs_attention": "No se pudo enviar un cambio. Revíselo para reintentar o eliminarlo.",
  },
});

export const isRtlLocale = (l: SyncLocale | string) => l === "ar";

/** Text for a key. An unknown locale falls back to English, an unknown key to the generic pending text; never an empty string. */
export function syncMessage(key: SyncMessageKey | string, locale: SyncLocale | string = "en"): string {
  const table = (SYNC_MESSAGES as Record<string, Record<string, string>>)[locale] ?? SYNC_MESSAGES.en;
  return table[key] ?? SYNC_MESSAGES.en[key as SyncMessageKey] ?? SYNC_MESSAGES.en["sync.pending"];
}

/** Message key for an engine state. */
export const stateMessageKey = (state: "idle" | "draining" | "waiting_for_network" | "backing_off" | "needs_sign_in" | "disabled" | "error"): SyncMessageKey => `sync.state.${state}`;
