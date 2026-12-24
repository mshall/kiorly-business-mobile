import type { CaptureLocale } from "./types";
import type { CaptureStringKey } from "./i18n";

/** Default wording for the SDK UI. Apps may override through their own i18n; every key must exist in all four locales (checked by test). */
export const CAPTURE_STRINGS: Readonly<Record<CaptureLocale, Readonly<Record<CaptureStringKey, string>>>> = {
  en: {
    "documentCapture.scan": "Scan document", "documentCapture.import": "Choose a file", "documentCapture.retake": "Retake", "documentCapture.cancel": "Cancel",
    "documentCapture.addPage": "Add page", "documentCapture.removePage": "Remove page", "documentCapture.done": "Done", "documentCapture.preview": "Preview",
    "documentCapture.pageOf": "Page {{current}} of {{total}}", "documentCapture.quality.ACCEPTABLE": "Looks good", "documentCapture.quality.WARNING": "Check this page",
    "documentCapture.quality.UNACCEPTABLE": "Please retake this page", "documentCapture.quality.UNSUPPORTED": "Quality could not be checked",
    "documentCapture.permission.camera": "Allow the camera to scan documents", "documentCapture.unavailable": "Scanning is not available on this device",
  },
  ar: {
    "documentCapture.scan": "مسح المستند", "documentCapture.import": "اختيار ملف", "documentCapture.retake": "إعادة الالتقاط", "documentCapture.cancel": "إلغاء",
    "documentCapture.addPage": "إضافة صفحة", "documentCapture.removePage": "حذف الصفحة", "documentCapture.done": "تم", "documentCapture.preview": "معاينة",
    "documentCapture.pageOf": "صفحة {{current}} من {{total}}", "documentCapture.quality.ACCEPTABLE": "الجودة جيدة", "documentCapture.quality.WARNING": "راجع هذه الصفحة",
    "documentCapture.quality.UNACCEPTABLE": "يرجى إعادة التقاط هذه الصفحة", "documentCapture.quality.UNSUPPORTED": "تعذر فحص الجودة",
    "documentCapture.permission.camera": "اسمح بالكاميرا لمسح المستندات", "documentCapture.unavailable": "المسح غير متاح على هذا الجهاز",
  },
  fr: {
    "documentCapture.scan": "Numériser le document", "documentCapture.import": "Choisir un fichier", "documentCapture.retake": "Reprendre", "documentCapture.cancel": "Annuler",
    "documentCapture.addPage": "Ajouter une page", "documentCapture.removePage": "Supprimer la page", "documentCapture.done": "Terminé", "documentCapture.preview": "Aperçu",
    "documentCapture.pageOf": "Page {{current}} sur {{total}}", "documentCapture.quality.ACCEPTABLE": "Qualité correcte", "documentCapture.quality.WARNING": "Vérifiez cette page",
    "documentCapture.quality.UNACCEPTABLE": "Veuillez reprendre cette page", "documentCapture.quality.UNSUPPORTED": "La qualité n'a pas pu être vérifiée",
    "documentCapture.permission.camera": "Autorisez l'appareil photo pour numériser des documents", "documentCapture.unavailable": "La numérisation n'est pas disponible sur cet appareil",
  },
  es: {
    "documentCapture.scan": "Escanear documento", "documentCapture.import": "Elegir un archivo", "documentCapture.retake": "Repetir", "documentCapture.cancel": "Cancelar",
    "documentCapture.addPage": "Añadir página", "documentCapture.removePage": "Quitar página", "documentCapture.done": "Listo", "documentCapture.preview": "Vista previa",
    "documentCapture.pageOf": "Página {{current}} de {{total}}", "documentCapture.quality.ACCEPTABLE": "Se ve bien", "documentCapture.quality.WARNING": "Revisa esta página",
    "documentCapture.quality.UNACCEPTABLE": "Vuelve a tomar esta página", "documentCapture.quality.UNSUPPORTED": "No se pudo comprobar la calidad",
    "documentCapture.permission.camera": "Permite la cámara para escanear documentos", "documentCapture.unavailable": "El escaneo no está disponible en este dispositivo",
  },
};
