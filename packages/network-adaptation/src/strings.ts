import type { AdaptationSnapshot } from "./controller";

export const NETWORK_LOCALES = ["ar", "en", "fr", "es"] as const;
export type NetworkLocale = (typeof NETWORK_LOCALES)[number];

export const NETWORK_STRING_KEYS = ["network.offline", "network.slow", "network.dataSaver", "network.uploadDeferred", "network.willRetry"] as const;
export type NetworkStringKey = (typeof NETWORK_STRING_KEYS)[number];

/** Default wording; apps may use their own i18n with the same keys. Every key exists in all four locales (checked by test). `{{seconds}}` is the only placeholder. */
export const NETWORK_STRINGS: Readonly<Record<NetworkLocale, Readonly<Record<NetworkStringKey, string>>>> = {
  en: {
    "network.offline": "You are offline. Your changes are saved and will be sent when you reconnect.",
    "network.slow": "The connection is slow. Large items may take longer.",
    "network.dataSaver": "Data saver is on. Large downloads and previews are reduced.",
    "network.uploadDeferred": "This upload is waiting for a better connection.",
    "network.willRetry": "Trying again in {{seconds}} seconds.",
  },
  ar: {
    "network.offline": "أنت غير متصل بالإنترنت. تم حفظ تغييراتك وسيتم إرسالها عند عودة الاتصال.",
    "network.slow": "الاتصال بطيء. قد تستغرق العناصر الكبيرة وقتًا أطول.",
    "network.dataSaver": "وضع توفير البيانات مفعّل. تم تقليل التنزيلات الكبيرة والمعاينات.",
    "network.uploadDeferred": "هذا الرفع ينتظر اتصالًا أفضل.",
    "network.willRetry": "سنحاول مرة أخرى بعد {{seconds}} ثانية.",
  },
  fr: {
    "network.offline": "Vous êtes hors ligne. Vos modifications sont enregistrées et seront envoyées au retour de la connexion.",
    "network.slow": "La connexion est lente. Les éléments volumineux peuvent prendre plus de temps.",
    "network.dataSaver": "L'économiseur de données est activé. Les gros téléchargements et aperçus sont réduits.",
    "network.uploadDeferred": "Cet envoi attend une meilleure connexion.",
    "network.willRetry": "Nouvelle tentative dans {{seconds}} secondes.",
  },
  es: {
    "network.offline": "Estás sin conexión. Tus cambios están guardados y se enviarán cuando vuelvas a conectarte.",
    "network.slow": "La conexión es lenta. Los elementos grandes pueden tardar más.",
    "network.dataSaver": "El ahorro de datos está activado. Se reducen las descargas grandes y las vistas previas.",
    "network.uploadDeferred": "Este envío espera una conexión mejor.",
    "network.willRetry": "Reintentando en {{seconds}} segundos.",
  },
};

/** Which notice (if any) a screen should show for this verdict. Offline wins over slow, slow over data saver. UNKNOWN shows nothing: it is not a fault. */
export function noticeKeyFor(s: AdaptationSnapshot): NetworkStringKey | null {
  if (!s.enabled) return null;
  if (s.connection === "OFFLINE") return "network.offline";
  if (s.connection === "SLOW") return "network.slow";
  return s.dataSaver ? "network.dataSaver" : null;
}

export function formatNetworkString(locale: NetworkLocale, key: NetworkStringKey, values: Readonly<Record<string, string | number>> = {}): string {
  return NETWORK_STRINGS[locale][key].replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}
