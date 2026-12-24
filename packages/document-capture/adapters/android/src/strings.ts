import type { CaptureLocale } from "./contract";

/**
 * Android-specific wording (permission rationale, first-use download, unsupported device). The shared SDK strings live in the contract package;
 * these keys are additive and apps may override them through their own i18n. All four locales are required (checked by test).
 * Wording is machine-assisted drafting and needs the same human review as the rest of the ar/fr/es set before it ships to patients or staff.
 */
export const ANDROID_STRING_KEYS = [
  "documentCapture.android.permission.rationale",
  "documentCapture.android.permission.blocked",
  "documentCapture.android.permission.allow",
  "documentCapture.android.permission.notNow",
  "documentCapture.android.permission.openSettings",
  "documentCapture.android.download.title",
  "documentCapture.android.download.body",
  "documentCapture.android.download.start",
  "documentCapture.android.download.progress",
  "documentCapture.android.download.offline",
  "documentCapture.android.download.failed",
  "documentCapture.android.fallback.useImport",
  "documentCapture.android.unsupported.device",
  "documentCapture.android.unsupported.playServices",
] as const;
export type AndroidStringKey = (typeof ANDROID_STRING_KEYS)[number];

export const ANDROID_STRINGS: Readonly<Record<CaptureLocale, Readonly<Record<AndroidStringKey, string>>>> = {
  en: {
    "documentCapture.android.permission.rationale": "The camera is used only to photograph the document you choose. Nothing is sent anywhere until you confirm.",
    "documentCapture.android.permission.blocked": "Camera access is turned off. You can allow it in the app settings, or choose a file instead.",
    "documentCapture.android.permission.allow": "Allow camera",
    "documentCapture.android.permission.notNow": "Not now",
    "documentCapture.android.permission.openSettings": "Open settings",
    "documentCapture.android.download.title": "Scanner setup",
    "documentCapture.android.download.body": "The document scanner needs a one-time download. It may use mobile data.",
    "documentCapture.android.download.start": "Download scanner",
    "documentCapture.android.download.progress": "Downloading scanner: {{percent}}%",
    "documentCapture.android.download.offline": "The scanner is not ready and you are offline. Choose a file or take a photo instead.",
    "documentCapture.android.download.failed": "The scanner could not be downloaded. Try again, or choose a file instead.",
    "documentCapture.android.fallback.useImport": "Choose a file instead",
    "documentCapture.android.unsupported.device": "This device cannot run the document scanner. Choose a file or take a photo instead.",
    "documentCapture.android.unsupported.playServices": "Google Play services is missing, disabled or out of date. Choose a file or take a photo instead.",
  },
  ar: {
    "documentCapture.android.permission.rationale": "تُستخدم الكاميرا فقط لتصوير المستند الذي تختاره. لا يُرسل شيء إلى أي جهة قبل أن تؤكد.",
    "documentCapture.android.permission.blocked": "الوصول إلى الكاميرا متوقف. يمكنك السماح به من إعدادات التطبيق، أو اختيار ملف بدلاً من ذلك.",
    "documentCapture.android.permission.allow": "السماح بالكاميرا",
    "documentCapture.android.permission.notNow": "ليس الآن",
    "documentCapture.android.permission.openSettings": "فتح الإعدادات",
    "documentCapture.android.download.title": "إعداد الماسح",
    "documentCapture.android.download.body": "يحتاج ماسح المستندات إلى تنزيل لمرة واحدة. قد يستهلك بيانات الجوال.",
    "documentCapture.android.download.start": "تنزيل الماسح",
    "documentCapture.android.download.progress": "جارٍ تنزيل الماسح: {{percent}}٪",
    "documentCapture.android.download.offline": "الماسح غير جاهز وأنت غير متصل بالإنترنت. اختر ملفاً أو التقط صورة بدلاً من ذلك.",
    "documentCapture.android.download.failed": "تعذر تنزيل الماسح. حاول مرة أخرى، أو اختر ملفاً بدلاً من ذلك.",
    "documentCapture.android.fallback.useImport": "اختيار ملف بدلاً من ذلك",
    "documentCapture.android.unsupported.device": "هذا الجهاز لا يستطيع تشغيل ماسح المستندات. اختر ملفاً أو التقط صورة بدلاً من ذلك.",
    "documentCapture.android.unsupported.playServices": "خدمات Google Play غير موجودة أو متوقفة أو قديمة. اختر ملفاً أو التقط صورة بدلاً من ذلك.",
  },
  fr: {
    "documentCapture.android.permission.rationale": "L'appareil photo sert uniquement à photographier le document que vous choisissez. Rien n'est envoyé avant votre confirmation.",
    "documentCapture.android.permission.blocked": "L'accès à l'appareil photo est désactivé. Vous pouvez l'autoriser dans les réglages de l'application, ou choisir un fichier.",
    "documentCapture.android.permission.allow": "Autoriser l'appareil photo",
    "documentCapture.android.permission.notNow": "Pas maintenant",
    "documentCapture.android.permission.openSettings": "Ouvrir les réglages",
    "documentCapture.android.download.title": "Configuration du scanner",
    "documentCapture.android.download.body": "Le scanner de documents nécessite un téléchargement unique. Il peut utiliser les données mobiles.",
    "documentCapture.android.download.start": "Télécharger le scanner",
    "documentCapture.android.download.progress": "Téléchargement du scanner : {{percent}} %",
    "documentCapture.android.download.offline": "Le scanner n'est pas prêt et vous êtes hors ligne. Choisissez un fichier ou prenez une photo.",
    "documentCapture.android.download.failed": "Le scanner n'a pas pu être téléchargé. Réessayez, ou choisissez un fichier.",
    "documentCapture.android.fallback.useImport": "Choisir un fichier à la place",
    "documentCapture.android.unsupported.device": "Cet appareil ne peut pas exécuter le scanner de documents. Choisissez un fichier ou prenez une photo.",
    "documentCapture.android.unsupported.playServices": "Google Play services est absent, désactivé ou obsolète. Choisissez un fichier ou prenez une photo.",
  },
  es: {
    "documentCapture.android.permission.rationale": "La cámara se usa solo para fotografiar el documento que elijas. No se envía nada hasta que lo confirmes.",
    "documentCapture.android.permission.blocked": "El acceso a la cámara está desactivado. Puedes permitirlo en los ajustes de la aplicación, o elegir un archivo.",
    "documentCapture.android.permission.allow": "Permitir cámara",
    "documentCapture.android.permission.notNow": "Ahora no",
    "documentCapture.android.permission.openSettings": "Abrir ajustes",
    "documentCapture.android.download.title": "Configuración del escáner",
    "documentCapture.android.download.body": "El escáner de documentos necesita una descarga única. Puede usar datos móviles.",
    "documentCapture.android.download.start": "Descargar escáner",
    "documentCapture.android.download.progress": "Descargando escáner: {{percent}} %",
    "documentCapture.android.download.offline": "El escáner no está listo y no tienes conexión. Elige un archivo o haz una foto.",
    "documentCapture.android.download.failed": "No se pudo descargar el escáner. Inténtalo de nuevo o elige un archivo.",
    "documentCapture.android.fallback.useImport": "Elegir un archivo en su lugar",
    "documentCapture.android.unsupported.device": "Este dispositivo no puede ejecutar el escáner de documentos. Elige un archivo o haz una foto.",
    "documentCapture.android.unsupported.playServices": "Google Play services falta, está desactivado o desactualizado. Elige un archivo o haz una foto.",
  },
};

export function androidString(locale: CaptureLocale, key: AndroidStringKey, vars?: Readonly<Record<string, string | number>>): string {
  const raw = ANDROID_STRINGS[locale]?.[key] ?? ANDROID_STRINGS.en[key];
  return vars ? raw.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars[k] ?? "")) : raw;
}
