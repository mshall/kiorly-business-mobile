export interface WalletNfcLabels {
  readonly menuTitle: string;
  readonly menuHint: string;
  readonly addToWallet: string;
  readonly scanNfc: string;
  readonly walletUnavailable: string;
  readonly nfcUnavailable: string;
  readonly inAppCodeLabel: string;
  readonly manualCodeHint: string;
  readonly walletAdded: string;
  readonly nfcReadDone: string;
}

/** New WN-10 UI strings. All flagged MACHINE_DRAFT pending human review (founder-gated); no clinical or identity content. */
export const WALLET_NFC_LABELS: Readonly<Record<"ar" | "en" | "fr" | "es", WalletNfcLabels>> = Object.freeze({
  en: Object.freeze({
    menuTitle: "Wallet pass and NFC",
    menuHint: "Add a pass to your wallet or read a tag. The in-app code always stays available.",
    addToWallet: "Add to wallet",
    scanNfc: "Read NFC tag",
    walletUnavailable: "Wallet pass could not be added. Use the code in the app instead.",
    nfcUnavailable: "Tag could not be read. Enter the code manually instead.",
    inAppCodeLabel: "In-app code",
    manualCodeHint: "Show your in-app code on the code screen.",
    walletAdded: "Pass added to your wallet.",
    nfcReadDone: "Tag read.",
  }),
  ar: Object.freeze({
    menuTitle: "بطاقة المحفظة و NFC",
    menuHint: "أضف بطاقة إلى المحفظة أو اقرأ بطاقة قرب. يبقى الرمز داخل التطبيق متاحا دائما.",
    addToWallet: "أضف إلى المحفظة",
    scanNfc: "قراءة بطاقة NFC",
    walletUnavailable: "تعذر إضافة البطاقة إلى المحفظة. استخدم الرمز داخل التطبيق بدلا من ذلك.",
    nfcUnavailable: "تعذر قراءة البطاقة. أدخل الرمز يدويا بدلا من ذلك.",
    inAppCodeLabel: "الرمز داخل التطبيق",
    manualCodeHint: "اعرض الرمز داخل التطبيق من شاشة الرمز.",
    walletAdded: "تمت إضافة البطاقة إلى المحفظة.",
    nfcReadDone: "تمت قراءة البطاقة.",
  }),
  fr: Object.freeze({
    menuTitle: "Carte de portefeuille et NFC",
    menuHint: "Ajoutez une carte à votre portefeuille ou lisez une étiquette. Le code dans l'application reste toujours disponible.",
    addToWallet: "Ajouter au portefeuille",
    scanNfc: "Lire une étiquette NFC",
    walletUnavailable: "La carte n'a pas pu être ajoutée. Utilisez le code dans l'application à la place.",
    nfcUnavailable: "L'étiquette n'a pas pu être lue. Saisissez le code manuellement à la place.",
    inAppCodeLabel: "Code dans l'application",
    manualCodeHint: "Affichez votre code dans l'application depuis l'écran du code.",
    walletAdded: "Carte ajoutée à votre portefeuille.",
    nfcReadDone: "Étiquette lue.",
  }),
  es: Object.freeze({
    menuTitle: "Tarjeta de cartera y NFC",
    menuHint: "Añada una tarjeta a su cartera o lea una etiqueta. El código en la aplicación sigue disponible siempre.",
    addToWallet: "Añadir a la cartera",
    scanNfc: "Leer etiqueta NFC",
    walletUnavailable: "No se pudo añadir la tarjeta. Use el código en la aplicación en su lugar.",
    nfcUnavailable: "No se pudo leer la etiqueta. Introduzca el código manualmente.",
    inAppCodeLabel: "Código en la aplicación",
    manualCodeHint: "Muestre su código en la aplicación desde la pantalla de código.",
    walletAdded: "Tarjeta añadida a su cartera.",
    nfcReadDone: "Etiqueta leída.",
  }),
});

export const WALLET_NFC_LABELS_REVIEW_STATUS: Record<"ar" | "en" | "fr" | "es", "MACHINE_DRAFT"> = Object.freeze({
  ar: "MACHINE_DRAFT", en: "MACHINE_DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT",
});

export function walletNfcLabels(locale: string): WalletNfcLabels {
  const base = (locale || "en").slice(0, 2).toLowerCase();
  return WALLET_NFC_LABELS[base as keyof typeof WALLET_NFC_LABELS] ?? WALLET_NFC_LABELS.en;
}
