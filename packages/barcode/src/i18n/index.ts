export const BARCODE_LOCALES = ["ar", "en", "fr", "es"] as const;
export type BarcodeLocale = (typeof BARCODE_LOCALES)[number];
export const RTL_LOCALES: readonly string[] = ["ar"];
export const isRtl = (l: string) => RTL_LOCALES.includes(normaliseLocale(l));

/** Every key must exist in all four locales (the test fails otherwise). */
export const BARCODE_STRING_KEYS = [
  "barcode.scan", "barcode.title", "barcode.hint", "barcode.manualEntry", "barcode.go", "barcode.torch", "barcode.close",
  "barcode.permission", "barcode.grantPermission", "barcode.unsupported", "barcode.notRecognised", "barcode.scanned", "barcode.disabled",
] as const;
export type BarcodeStringKey = (typeof BARCODE_STRING_KEYS)[number];

export const BARCODE_STRINGS: Record<BarcodeLocale, Record<BarcodeStringKey, string>> = {
  en: {
    "barcode.scan": "Scan code", "barcode.title": "Scan a barcode or QR code", "barcode.hint": "Point the camera at the code. You can also type it.",
    "barcode.manualEntry": "Enter the code", "barcode.go": "Go", "barcode.torch": "Flashlight", "barcode.close": "Close",
    "barcode.permission": "Camera access is needed to scan codes.", "barcode.grantPermission": "Allow camera", "barcode.unsupported": "Scanning is not available on this device. Type the code instead.",
    "barcode.notRecognised": "This code was not recognised.", "barcode.scanned": "Code scanned", "barcode.disabled": "Scanning is switched off. Type the code instead.",
  },
  ar: {
    "barcode.scan": "مسح الرمز", "barcode.title": "امسح الباركود أو رمز QR", "barcode.hint": "وجّه الكاميرا نحو الرمز، أو اكتبه يدويًا.",
    "barcode.manualEntry": "أدخل الرمز", "barcode.go": "متابعة", "barcode.torch": "مصباح الكاميرا", "barcode.close": "إغلاق",
    "barcode.permission": "نحتاج إذن الكاميرا لمسح الرموز.", "barcode.grantPermission": "السماح بالكاميرا", "barcode.unsupported": "المسح غير متاح على هذا الجهاز. اكتب الرمز يدويًا.",
    "barcode.notRecognised": "لم يتم التعرف على هذا الرمز.", "barcode.scanned": "تم مسح الرمز", "barcode.disabled": "المسح متوقف حاليًا. اكتب الرمز يدويًا.",
  },
  fr: {
    "barcode.scan": "Scanner le code", "barcode.title": "Scanner un code-barres ou un code QR", "barcode.hint": "Dirigez la caméra vers le code. Vous pouvez aussi le saisir.",
    "barcode.manualEntry": "Saisir le code", "barcode.go": "Valider", "barcode.torch": "Lampe torche", "barcode.close": "Fermer",
    "barcode.permission": "L'accès à la caméra est nécessaire pour scanner les codes.", "barcode.grantPermission": "Autoriser la caméra", "barcode.unsupported": "Le scan n'est pas disponible sur cet appareil. Saisissez le code.",
    "barcode.notRecognised": "Ce code n'a pas été reconnu.", "barcode.scanned": "Code scanné", "barcode.disabled": "Le scan est désactivé. Saisissez le code.",
  },
  es: {
    "barcode.scan": "Escanear código", "barcode.title": "Escanear un código de barras o QR", "barcode.hint": "Apunte la cámara al código. También puede escribirlo.",
    "barcode.manualEntry": "Introducir el código", "barcode.go": "Aceptar", "barcode.torch": "Linterna", "barcode.close": "Cerrar",
    "barcode.permission": "Se necesita acceso a la cámara para escanear códigos.", "barcode.grantPermission": "Permitir cámara", "barcode.unsupported": "El escaneo no está disponible en este dispositivo. Escriba el código.",
    "barcode.notRecognised": "No se reconoció este código.", "barcode.scanned": "Código escaneado", "barcode.disabled": "El escaneo está desactivado. Escriba el código.",
  },
};

/** "ar-EG" -> "ar". Unknown languages resolve to English (the platform source language), never to an empty string. */
export function normaliseLocale(l: string): BarcodeLocale {
  const base = (l ?? "").toLowerCase().split(/[-_]/)[0] as BarcodeLocale;
  return (BARCODE_LOCALES as readonly string[]).includes(base) ? base : "en";
}

export const barcodeLabel = (locale: string, key: BarcodeStringKey): string => BARCODE_STRINGS[normaliseLocale(locale)][key];
