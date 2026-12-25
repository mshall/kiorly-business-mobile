import type { WalletResult } from "./flow";
import type { PassKind, WalletLocale } from "./types";

export const WALLET_LOCALES: readonly WalletLocale[] = ["ar", "en", "fr", "es"];
export type WalletMessageKey =
  | "wallet.add" | "wallet.added" | "wallet.already_added" | "wallet.cancelled" | "wallet.failed" | "wallet.unsupported" | "wallet.unavailable" | "wallet.disabled" | "wallet.invalid"
  | "pass.title.appointment" | "pass.title.queue_ticket" | "pass.title.membership";
export const WALLET_MESSAGE_KEYS: readonly WalletMessageKey[] = [
  "wallet.add", "wallet.added", "wallet.already_added", "wallet.cancelled", "wallet.failed", "wallet.unsupported", "wallet.unavailable", "wallet.disabled", "wallet.invalid",
  "pass.title.appointment", "pass.title.queue_ticket", "pass.title.membership",
];
/** Arabic and English are author drafts; French and Spanish are machine drafts awaiting human review (the wording is not clinical or legal). */
export const WALLET_STRING_REVIEW_STATUS: Record<WalletLocale, "DRAFT" | "MACHINE_DRAFT"> = { ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" };

/** UI text: no name, no health detail, no pass content. */
export const WALLET_MESSAGES: Readonly<Record<WalletLocale, Readonly<Record<WalletMessageKey, string>>>> = Object.freeze({
  en: {
    "wallet.add": "Add to wallet",
    "wallet.added": "Added to your wallet.",
    "wallet.already_added": "This pass is already in your wallet.",
    "wallet.cancelled": "Nothing was added.",
    "wallet.failed": "The pass could not be added. You can still show the code in the app.",
    "wallet.unsupported": "This device cannot add passes to a wallet. Show the code in the app instead.",
    "wallet.unavailable": "Your wallet is not ready. Open the wallet app once, then try again, or show the code in the app.",
    "wallet.disabled": "Wallet passes are switched off right now. Show the code in the app instead.",
    "wallet.invalid": "This pass cannot be created. Show the code in the app instead.",
    "pass.title.appointment": "Appointment",
    "pass.title.queue_ticket": "Queue ticket",
    "pass.title.membership": "Membership",
  },
  ar: {
    "wallet.add": "أضف إلى المحفظة",
    "wallet.added": "تمت الإضافة إلى محفظتك.",
    "wallet.already_added": "هذه البطاقة موجودة بالفعل في محفظتك.",
    "wallet.cancelled": "لم تتم إضافة شيء.",
    "wallet.failed": "تعذرت إضافة البطاقة. ما زال بإمكانك عرض الرمز داخل التطبيق.",
    "wallet.unsupported": "هذا الجهاز لا يدعم إضافة البطاقات إلى المحفظة. اعرض الرمز داخل التطبيق بدلا من ذلك.",
    "wallet.unavailable": "المحفظة غير جاهزة. افتح تطبيق المحفظة مرة ثم حاول مجددا، أو اعرض الرمز داخل التطبيق.",
    "wallet.disabled": "بطاقات المحفظة متوقفة حاليا. اعرض الرمز داخل التطبيق بدلا من ذلك.",
    "wallet.invalid": "تعذر إنشاء هذه البطاقة. اعرض الرمز داخل التطبيق بدلا من ذلك.",
    "pass.title.appointment": "موعد",
    "pass.title.queue_ticket": "تذكرة دور",
    "pass.title.membership": "عضوية",
  },
  fr: {
    "wallet.add": "Ajouter au portefeuille",
    "wallet.added": "Ajouté à votre portefeuille.",
    "wallet.already_added": "Ce pass est déjà dans votre portefeuille.",
    "wallet.cancelled": "Rien n'a été ajouté.",
    "wallet.failed": "Le pass n'a pas pu être ajouté. Vous pouvez toujours afficher le code dans l'application.",
    "wallet.unsupported": "Cet appareil ne peut pas ajouter de pass à un portefeuille. Affichez plutôt le code dans l'application.",
    "wallet.unavailable": "Votre portefeuille n'est pas prêt. Ouvrez l'application portefeuille une fois puis réessayez, ou affichez le code dans l'application.",
    "wallet.disabled": "Les pass de portefeuille sont désactivés pour le moment. Affichez plutôt le code dans l'application.",
    "wallet.invalid": "Ce pass ne peut pas être créé. Affichez plutôt le code dans l'application.",
    "pass.title.appointment": "Rendez-vous",
    "pass.title.queue_ticket": "Ticket de file d'attente",
    "pass.title.membership": "Adhésion",
  },
  es: {
    "wallet.add": "Añadir a la cartera",
    "wallet.added": "Añadido a tu cartera.",
    "wallet.already_added": "Este pase ya está en tu cartera.",
    "wallet.cancelled": "No se añadió nada.",
    "wallet.failed": "No se pudo añadir el pase. Aún puedes mostrar el código en la aplicación.",
    "wallet.unsupported": "Este dispositivo no puede añadir pases a una cartera. Muestra el código en la aplicación.",
    "wallet.unavailable": "Tu cartera no está lista. Abre la aplicación de la cartera una vez y vuelve a intentarlo, o muestra el código en la aplicación.",
    "wallet.disabled": "Los pases de cartera están desactivados por ahora. Muestra el código en la aplicación.",
    "wallet.invalid": "No se puede crear este pase. Muestra el código en la aplicación.",
    "pass.title.appointment": "Cita",
    "pass.title.queue_ticket": "Turno de cola",
    "pass.title.membership": "Membresía",
  },
});

/** Unknown locale falls back to English (explicit, not silent: the table is closed to four languages). */
export const walletString = (locale: WalletLocale, key: WalletMessageKey): string => (WALLET_MESSAGES[locale] ?? WALLET_MESSAGES.en)[key];
export const passTitle = (kind: PassKind, locale: WalletLocale): string => walletString(locale, `pass.title.${kind}` as WalletMessageKey);

const KEY_BY_STATUS: Record<WalletResult["status"], WalletMessageKey> = {
  added: "wallet.added", already_added: "wallet.already_added", cancelled: "wallet.cancelled", failed: "wallet.failed", unsupported: "wallet.unsupported",
  unavailable: "wallet.unavailable", disabled: "wallet.disabled", invalid: "wallet.invalid",
};
export const messageForResult = (result: WalletResult, locale: WalletLocale): string => walletString(locale, KEY_BY_STATUS[result.status]);
