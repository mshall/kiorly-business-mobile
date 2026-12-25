import type { WalletResult } from "./flow";
import type { PassKind, WalletLocale } from "./types";

export const WALLET_LOCALES: readonly WalletLocale[] = ["ar", "en", "fr", "es"];
export type WalletMessageKey =
  | "wallet.add" | "wallet.added" | "wallet.already_added" | "wallet.cancelled" | "wallet.failed" | "wallet.unsupported" | "wallet.unavailable" | "wallet.disabled" | "wallet.invalid"
  | "pass.title.appointment" | "pass.title.queue_ticket" | "pass.title.membership"
  | "pass.title.patient_identity_ref"
  | "pass.title.passport_ref"
  | "pass.title.loyalty"
  | "pass.title.provider_identification"
  | "pass.title.facility_access"
  | "pass.title.event_service"
  | "wallet.preparing"
  | "wallet.awaiting_install"
  | "wallet.install_reported"
  | "wallet.active"
  | "wallet.updating"
  | "wallet.expired"
  | "wallet.revoked"
  | "wallet.replaced"
  | "wallet.revoke"
  | "wallet.revoke_requested"
  | "wallet.revoke_failed"
  | "wallet.update"
  | "wallet.update_requested"
  | "wallet.update_unsupported"
  | "wallet.update_failed"
  | "wallet.status_unknown";
export const WALLET_MESSAGE_KEYS: readonly WalletMessageKey[] = [
  "wallet.add", "wallet.added", "wallet.already_added", "wallet.cancelled", "wallet.failed", "wallet.unsupported", "wallet.unavailable", "wallet.disabled", "wallet.invalid",
  "pass.title.appointment", "pass.title.queue_ticket", "pass.title.membership",
  "pass.title.patient_identity_ref", "pass.title.passport_ref", "pass.title.loyalty", "pass.title.provider_identification", "pass.title.facility_access", "pass.title.event_service", "wallet.preparing", "wallet.awaiting_install", "wallet.install_reported", "wallet.active", "wallet.updating", "wallet.expired", "wallet.revoked", "wallet.replaced", "wallet.revoke", "wallet.revoke_requested", "wallet.revoke_failed", "wallet.update", "wallet.update_requested", "wallet.update_unsupported", "wallet.update_failed", "wallet.status_unknown",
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
    "pass.title.patient_identity_ref": "Identity reference",
    "pass.title.passport_ref": "Passport reference",
    "pass.title.loyalty": "Loyalty card",
    "pass.title.provider_identification": "Staff badge",
    "pass.title.facility_access": "Facility pass",
    "pass.title.event_service": "Event pass",
    "wallet.preparing": "Preparing your pass.",
    "wallet.awaiting_install": "Open your wallet app to finish adding this pass.",
    "wallet.install_reported": "This device reported adding the pass; confirmation is still pending.",
    "wallet.active": "The pass is active.",
    "wallet.updating": "Updating your pass.",
    "wallet.expired": "This pass has expired and is no longer valid.",
    "wallet.revoked": "This pass was revoked and cannot be used.",
    "wallet.replaced": "This pass was replaced by a newer pass.",
    "wallet.revoke": "Revoke pass",
    "wallet.revoke_requested": "Revocation requested. The server check stays authoritative.",
    "wallet.revoke_failed": "The pass could not be revoked here. Show the code in the app instead.",
    "wallet.update": "Update pass",
    "wallet.update_requested": "Update requested. The pass refreshes once confirmed.",
    "wallet.update_unsupported": "Updating this pass is not available for this wallet. Use the code in the app instead.",
    "wallet.update_failed": "The pass could not be updated. Show the code in the app instead.",
    "wallet.status_unknown": "Pass status could not be confirmed right now. Show the code in the app if available.",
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
    "pass.title.patient_identity_ref": "مرجع الهوية",
    "pass.title.passport_ref": "مرجع الجواز الرقمي",
    "pass.title.loyalty": "بطاقة الولاء",
    "pass.title.provider_identification": "شارة الموظف",
    "pass.title.facility_access": "تصريح منشأة",
    "pass.title.event_service": "تذكرة فعالية",
    "wallet.preparing": "جار تجهيز بطاقتك.",
    "wallet.awaiting_install": "افتح تطبيق المحفظة لإكمال إضافة البطاقة.",
    "wallet.install_reported": "أبلغ هذا الجهاز بإضافة البطاقة؛ التأكيد ما زال معلقا.",
    "wallet.active": "البطاقة فعالة.",
    "wallet.updating": "جار تحديث بطاقتك.",
    "wallet.expired": "انتهت صلاحية هذه البطاقة ولم تعد صالحة.",
    "wallet.revoked": "تم إلغاء هذه البطاقة ولا يمكن استخدامها.",
    "wallet.replaced": "تم استبدال هذه البطاقة ببطاقة أحدث.",
    "wallet.revoke": "إلغاء البطاقة",
    "wallet.revoke_requested": "تم طلب الإلغاء. يظل التحقق من الخادم هو المرجع الأساسي.",
    "wallet.revoke_failed": "تعذر إلغاء البطاقة هنا. اعرض الرمز داخل التطبيق بدلا من ذلك.",
    "wallet.update": "تحديث البطاقة",
    "wallet.update_requested": "تم طلب التحديث. تتحدث البطاقة فور تأكيدها.",
    "wallet.update_unsupported": "تحديث هذه البطاقة غير متاح لهذه المحفظة. استخدم الرمز داخل التطبيق بدلا من ذلك.",
    "wallet.update_failed": "تعذر تحديث البطاقة. اعرض الرمز داخل التطبيق بدلا من ذلك.",
    "wallet.status_unknown": "تعذر تأكيد حالة البطاقة حاليا. اعرض الرمز داخل التطبيق إن كان متاحا.",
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
    "pass.title.patient_identity_ref": "Référence d'identité",
    "pass.title.passport_ref": "Référence Passport",
    "pass.title.loyalty": "Carte de fidélité",
    "pass.title.provider_identification": "Badge du personnel",
    "pass.title.facility_access": "Badge d'accès",
    "pass.title.event_service": "Billet d'événement",
    "wallet.preparing": "Préparation de votre carte.",
    "wallet.awaiting_install": "Ouvrez votre application portefeuille pour terminer l'ajout.",
    "wallet.install_reported": "Cet appareil a signalé l'ajout ; confirmation encore en attente.",
    "wallet.active": "La carte est active.",
    "wallet.updating": "Mise à jour de votre carte.",
    "wallet.expired": "Cette carte a expiré et n'est plus valable.",
    "wallet.revoked": "Cette carte a été révoquée et ne peut plus être utilisée.",
    "wallet.replaced": "Cette carte a été remplacée par une nouvelle carte.",
    "wallet.revoke": "Révoquer la carte",
    "wallet.revoke_requested": "Révocation demandée. La vérification serveur reste décisive.",
    "wallet.revoke_failed": "Impossible de révoquer la carte ici. Affichez plutôt le code dans l'application.",
    "wallet.update": "Mettre à jour la carte",
    "wallet.update_requested": "Mise à jour demandée. La carte se met à jour une fois confirmée.",
    "wallet.update_unsupported": "La mise à jour de cette carte n'est pas disponible pour ce portefeuille. Utilisez le code dans l'application.",
    "wallet.update_failed": "La carte n'a pas pu être mise à jour. Affichez le code dans l'application.",
    "wallet.status_unknown": "L'état de la carte n'a pas pu être confirmé. Affichez le code dans l'application si disponible.",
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
    "pass.title.patient_identity_ref": "Referencia de identidad",
    "pass.title.passport_ref": "Referencia Passport",
    "pass.title.loyalty": "Tarjeta de fidelidad",
    "pass.title.provider_identification": "Credencial de personal",
    "pass.title.facility_access": "Pase de acceso",
    "pass.title.event_service": "Entrada de evento",
    "wallet.preparing": "Preparando su tarjeta.",
    "wallet.awaiting_install": "Abra su aplicación de cartera para terminar de añadirla.",
    "wallet.install_reported": "Este dispositivo informó de la adición; confirmación aún pendiente.",
    "wallet.active": "La tarjeta está activa.",
    "wallet.updating": "Actualizando su tarjeta.",
    "wallet.expired": "Esta tarjeta ha caducado y ya no es válida.",
    "wallet.revoked": "Esta tarjeta fue revocada y no se puede usar.",
    "wallet.replaced": "Esta tarjeta fue reemplazada por una más reciente.",
    "wallet.revoke": "Revocar tarjeta",
    "wallet.revoke_requested": "Revocación solicitada. La comprobación del servidor sigue siendo decisiva.",
    "wallet.revoke_failed": "No se pudo revocar la tarjeta aquí. Muestre el código en la aplicación.",
    "wallet.update": "Actualizar tarjeta",
    "wallet.update_requested": "Actualización solicitada. La tarjeta se actualiza al confirmarse.",
    "wallet.update_unsupported": "La actualización de esta tarjeta no está disponible para esta cartera. Use el código en la aplicación.",
    "wallet.update_failed": "No se pudo actualizar la tarjeta. Muestre el código en la aplicación.",
    "wallet.status_unknown": "No se pudo confirmar el estado de la tarjeta. Muestre el código en la aplicación si está disponible.",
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

const NEW_02_KEYS: ReadonlySet<string> = new Set(["pass.title.patient_identity_ref", "pass.title.passport_ref", "pass.title.loyalty", "pass.title.provider_identification", "pass.title.facility_access", "pass.title.event_service", "wallet.preparing", "wallet.awaiting_install", "wallet.install_reported", "wallet.active", "wallet.updating", "wallet.expired", "wallet.revoked", "wallet.replaced", "wallet.revoke", "wallet.revoke_requested", "wallet.revoke_failed", "wallet.update", "wallet.update_requested", "wallet.update_unsupported", "wallet.update_failed", "wallet.status_unknown"]);

export const WALLET_KEY_REVIEW_STATUS: Readonly<Record<WalletMessageKey, Record<WalletLocale, "DRAFT" | "MACHINE_DRAFT">>> = Object.freeze(
  Object.fromEntries(WALLET_MESSAGE_KEYS.map((k) => [k, Object.freeze({
    ar: NEW_02_KEYS.has(k) ? "MACHINE_DRAFT" : WALLET_STRING_REVIEW_STATUS.ar,
    en: NEW_02_KEYS.has(k) ? "MACHINE_DRAFT" : WALLET_STRING_REVIEW_STATUS.en,
    fr: WALLET_STRING_REVIEW_STATUS.fr,
    es: WALLET_STRING_REVIEW_STATUS.es,
  })])) as Record<WalletMessageKey, Record<WalletLocale, "DRAFT" | "MACHINE_DRAFT">>,
);

export const walletStringReviewStatus = (key: WalletMessageKey, locale: WalletLocale): "DRAFT" | "MACHINE_DRAFT" =>
  (WALLET_KEY_REVIEW_STATUS[key] ?? WALLET_KEY_REVIEW_STATUS["wallet.add"])[locale] ?? "MACHINE_DRAFT";
