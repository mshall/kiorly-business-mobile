import type { CaptureLocale } from "../types";
import type { QualityHintCode } from "./quality-model";

/**
 * Wording for the quality hints, ar/en/fr/es. The wording only tells the person what to do next; it never says anything about the document being
 * genuine, valid or correct. Human language review is tracked by DC-13; a test fails if any locale misses a key.
 */
export const HINT_STRINGS: Readonly<Record<CaptureLocale, Readonly<Record<QualityHintCode, string>>>> = {
  en: {
    STEADY_CAMERA: "Hold the camera steady and retake", REDUCE_GLARE: "Reduce the reflection or change the light angle", MORE_LIGHT: "Use more light",
    MOVE_CLOSER: "Move closer to the page", SHOW_ALL_EDGES: "Keep all four edges inside the frame", ALIGN_STRAIGHT: "Hold the page straight in the frame",
    PAGE_LOOKS_BLANK: "This page looks empty, check it is the page you meant", FILE_TOO_LARGE: "The file is large, retake at a lower size",
    USE_SUPPORTED_FILE_TYPE: "Choose a supported file type", QUALITY_NOT_MEASURED: "Quality was not checked on this device",
  },
  ar: {
    STEADY_CAMERA: "ثبّت الكاميرا وأعد الالتقاط", REDUCE_GLARE: "قلّل الانعكاس أو غيّر زاوية الإضاءة", MORE_LIGHT: "استخدم إضاءة أكثر",
    MOVE_CLOSER: "قرّب الكاميرا من الصفحة", SHOW_ALL_EDGES: "اجعل الحواف الأربع داخل الإطار", ALIGN_STRAIGHT: "اجعل الصفحة مستقيمة داخل الإطار",
    PAGE_LOOKS_BLANK: "تبدو الصفحة فارغة، تأكد أنها الصفحة المقصودة", FILE_TOO_LARGE: "حجم الملف كبير، أعد الالتقاط بحجم أصغر",
    USE_SUPPORTED_FILE_TYPE: "اختر نوع ملف مدعومًا", QUALITY_NOT_MEASURED: "لم تُفحص الجودة على هذا الجهاز",
  },
  fr: {
    STEADY_CAMERA: "Tenez l'appareil immobile et reprenez la photo", REDUCE_GLARE: "Réduisez le reflet ou changez l'angle de la lumière", MORE_LIGHT: "Utilisez plus de lumière",
    MOVE_CLOSER: "Rapprochez-vous de la page", SHOW_ALL_EDGES: "Gardez les quatre bords dans le cadre", ALIGN_STRAIGHT: "Tenez la page bien droite dans le cadre",
    PAGE_LOOKS_BLANK: "Cette page semble vide, assurez-vous que c'est la page voulue", FILE_TOO_LARGE: "Le fichier est volumineux, reprenez-le en plus petit",
    USE_SUPPORTED_FILE_TYPE: "Choisissez un type de fichier pris en charge", QUALITY_NOT_MEASURED: "La qualité n'a pas été vérifiée sur cet appareil",
  },
  es: {
    STEADY_CAMERA: "Mantén la cámara quieta y vuelve a tomarla", REDUCE_GLARE: "Reduce el reflejo o cambia el ángulo de la luz", MORE_LIGHT: "Usa más luz",
    MOVE_CLOSER: "Acércate a la página", SHOW_ALL_EDGES: "Mantén los cuatro bordes dentro del encuadre", ALIGN_STRAIGHT: "Mantén la página recta en el encuadre",
    PAGE_LOOKS_BLANK: "Esta página parece vacía, comprueba que sea la que querías", FILE_TOO_LARGE: "El archivo es grande, vuelve a tomarlo con menos tamaño",
    USE_SUPPORTED_FILE_TYPE: "Elige un tipo de archivo compatible", QUALITY_NOT_MEASURED: "No se comprobó la calidad en este dispositivo",
  },
};

/** Spoken and visible page count (avoids plural rules: one pattern, a number). Key: `documentCapture.pageCount`. */
export const PAGE_COUNT_STRINGS: Readonly<Record<CaptureLocale, string>> = {
  en: "Pages: {{count}}", ar: "عدد الصفحات: {{count}}", fr: "Pages : {{count}}", es: "Páginas: {{count}}",
};
