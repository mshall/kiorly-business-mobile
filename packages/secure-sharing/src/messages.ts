import type { ShareMessageKey } from "./errors";
import type { ShareLocale } from "./types";

export const SHARE_LOCALES: readonly ShareLocale[] = ["ar", "en", "fr", "es"];
export const SHARE_MESSAGE_KEYS: readonly ShareMessageKey[] = [
  "share.created", "share.secret_once", "share.sheet_message", "share.revoked", "share.revoke_failed", "share.unavailable", "share.code_prompt", "share.code_wrong", "share.rate_limited",
  "share.verification_required", "share.verification_failed", "share.granted", "share.disabled", "share.ttl_invalid", "share.recipient_required", "share.error_generic",
];

/** UI-safe text: no name, no category, no code, no record content. Clinical and legal wording review is a human step (UNVERIFIED until a reviewer signs off). */
export const SHARE_MESSAGES: Readonly<Record<ShareLocale, Readonly<Record<ShareMessageKey, string>>>> = Object.freeze({
  en: {
    "share.created": "The secure link is ready.",
    "share.secret_once": "This access code is shown once. Give it to the recipient by a different route than the link, for example by phone. It cannot be shown again.",
    "share.sheet_message": "A secure link was shared with you. You will need the access code from the sender.",
    "share.revoked": "Sharing stopped. The link no longer works.",
    "share.revoke_failed": "Sharing could not be stopped. Try again.",
    "share.unavailable": "This link is not available. It may have expired or been stopped.",
    "share.code_prompt": "Enter the access code you received from the sender.",
    "share.code_wrong": "That code did not work. Check it and try again.",
    "share.rate_limited": "Too many attempts. Wait a little and try again.",
    "share.verification_required": "One more step: confirm it is you with the verification we sent.",
    "share.verification_failed": "The verification did not match. Try again.",
    "share.granted": "Access is open for a short time.",
    "share.disabled": "Secure sharing is switched off right now.",
    "share.ttl_invalid": "Choose a shorter time or fewer openings for this share.",
    "share.recipient_required": "Choose the recipient before sharing this.",
    "share.error_generic": "Something went wrong. Nothing was shared.",
  },
  ar: {
    "share.created": "الرابط الآمن جاهز.",
    "share.secret_once": "رمز الدخول هذا يظهر مرة واحدة فقط. أعطه للمستلم بطريقة مختلفة عن الرابط، مثل الاتصال الهاتفي. لا يمكن عرضه مرة أخرى.",
    "share.sheet_message": "تمت مشاركة رابط آمن معك. ستحتاج إلى رمز الدخول من المُرسل.",
    "share.revoked": "تم إيقاف المشاركة. الرابط لم يعد يعمل.",
    "share.revoke_failed": "تعذّر إيقاف المشاركة. حاول مرة أخرى.",
    "share.unavailable": "هذا الرابط غير متاح. ربما انتهت صلاحيته أو تم إيقافه.",
    "share.code_prompt": "أدخل رمز الدخول الذي وصلك من المُرسل.",
    "share.code_wrong": "هذا الرمز غير صحيح. راجعه وحاول مرة أخرى.",
    "share.rate_limited": "محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.",
    "share.verification_required": "خطوة أخيرة: أكّد هويتك بالتحقق الذي أرسلناه.",
    "share.verification_failed": "التحقق غير مطابق. حاول مرة أخرى.",
    "share.granted": "تم فتح الوصول لفترة قصيرة.",
    "share.disabled": "المشاركة الآمنة متوقفة حالياً.",
    "share.ttl_invalid": "اختر مدة أقصر أو عدد فتحات أقل لهذه المشاركة.",
    "share.recipient_required": "اختر المستلم قبل المشاركة.",
    "share.error_generic": "حدث خطأ. لم تتم مشاركة أي شيء.",
  },
  fr: {
    "share.created": "Le lien sécurisé est prêt.",
    "share.secret_once": "Ce code d'accès n'est affiché qu'une seule fois. Transmettez-le au destinataire par un autre moyen que le lien, par exemple par téléphone. Il ne pourra plus être affiché.",
    "share.sheet_message": "Un lien sécurisé a été partagé avec vous. Vous aurez besoin du code d'accès de l'expéditeur.",
    "share.revoked": "Le partage est arrêté. Le lien ne fonctionne plus.",
    "share.revoke_failed": "Le partage n'a pas pu être arrêté. Réessayez.",
    "share.unavailable": "Ce lien n'est pas disponible. Il a peut-être expiré ou été arrêté.",
    "share.code_prompt": "Saisissez le code d'accès reçu de l'expéditeur.",
    "share.code_wrong": "Ce code n'a pas fonctionné. Vérifiez-le et réessayez.",
    "share.rate_limited": "Trop de tentatives. Patientez un peu et réessayez.",
    "share.verification_required": "Une dernière étape : confirmez votre identité avec la vérification envoyée.",
    "share.verification_failed": "La vérification ne correspond pas. Réessayez.",
    "share.granted": "L'accès est ouvert pour une courte durée.",
    "share.disabled": "Le partage sécurisé est désactivé pour le moment.",
    "share.ttl_invalid": "Choisissez une durée plus courte ou moins d'ouvertures pour ce partage.",
    "share.recipient_required": "Choisissez le destinataire avant de partager.",
    "share.error_generic": "Une erreur est survenue. Rien n'a été partagé.",
  },
  es: {
    "share.created": "El enlace seguro está listo.",
    "share.secret_once": "Este código de acceso se muestra una sola vez. Entréguelo al destinatario por una vía distinta al enlace, por ejemplo por teléfono. No se podrá mostrar de nuevo.",
    "share.sheet_message": "Se ha compartido con usted un enlace seguro. Necesitará el código de acceso del remitente.",
    "share.revoked": "Se detuvo el uso compartido. El enlace ya no funciona.",
    "share.revoke_failed": "No se pudo detener el uso compartido. Inténtelo de nuevo.",
    "share.unavailable": "Este enlace no está disponible. Puede haber caducado o haberse detenido.",
    "share.code_prompt": "Introduzca el código de acceso que recibió del remitente.",
    "share.code_wrong": "Ese código no funcionó. Compruébelo e inténtelo de nuevo.",
    "share.rate_limited": "Demasiados intentos. Espere un momento e inténtelo de nuevo.",
    "share.verification_required": "Un paso más: confirme que es usted con la verificación que enviamos.",
    "share.verification_failed": "La verificación no coincide. Inténtelo de nuevo.",
    "share.granted": "El acceso está abierto por un tiempo breve.",
    "share.disabled": "El uso compartido seguro está desactivado en este momento.",
    "share.ttl_invalid": "Elija un tiempo más corto o menos aperturas para este envío.",
    "share.recipient_required": "Elija al destinatario antes de compartir.",
    "share.error_generic": "Algo salió mal. No se compartió nada.",
  },
});

/** Text for a key; an unknown locale falls back to English (never to a raw key). */
export const createMessages = (locale: ShareLocale) => (key: ShareMessageKey): string => (SHARE_MESSAGES[locale] ?? SHARE_MESSAGES.en)[key];
