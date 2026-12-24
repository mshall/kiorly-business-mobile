import { fail } from "./errors";
import { CONSENT_LOCALES, isConsentLocale, type ConsentLocale } from "./fields";

export const RTL_LOCALES: readonly ConsentLocale[] = ["ar"];
export const isRtl = (l: ConsentLocale) => RTL_LOCALES.includes(l);

/**
 * Interface strings only. The consent TEXT is separate (see `consent-text.ts`), owned by counsel and never taken from here.
 * No string may claim legal effect: the tests scan every locale for such wording. Review status: MACHINE_DRAFT until a human reviews each language;
 * that review gates exposure of legal-adjacent copy, not the build.
 */
export const STRINGS_REVIEW_STATUS = "MACHINE_DRAFT" as const;

export const SIGNATURE_STRING_KEYS = [
  "consent.title", "consent.acknowledge", "consent.recorded", "consent.draftNotice", "consent.integrityNote",
  "consent.withdraw", "consent.withdrawConfirm", "consent.withdrawn", "consent.withdrawNeedsConnection",
  "signature.prompt", "signature.a11yLabel", "signature.clear", "signature.undo", "signature.confirm", "signature.cancel", "signature.tooShort", "signature.tapInstead",
  "receipt.label",
] as const;
export type SignatureStringKey = (typeof SIGNATURE_STRING_KEYS)[number];

export const SIGNATURE_STRINGS: Record<ConsentLocale, Record<SignatureStringKey, string>> = {
  en: {
    "consent.title": "Consent",
    "consent.acknowledge": "I have read this text and I agree",
    "consent.recorded": "Your acknowledgement was recorded",
    "consent.draftNotice": "Draft wording, not yet approved",
    "consent.integrityNote": "The code on this receipt shows the text has not changed since it was recorded. It does not prove identity and says nothing about legal effect.",
    "consent.withdraw": "Withdraw consent",
    "consent.withdrawConfirm": "Withdraw this consent now? This cannot be undone. You can give a new consent later.",
    "consent.withdrawn": "Consent withdrawn",
    "consent.withdrawNeedsConnection": "Connect to the internet to withdraw consent",
    "signature.prompt": "Sign inside the box",
    "signature.a11yLabel": "Signature area. Draw with a finger or a stylus.",
    "signature.clear": "Clear",
    "signature.undo": "Undo last stroke",
    "signature.confirm": "Confirm",
    "signature.cancel": "Cancel",
    "signature.tooShort": "The mark is too small. Please sign again, larger.",
    "signature.tapInstead": "Confirm with a tap instead",
    "receipt.label": "Recorded acknowledgement",
  },
  ar: {
    "consent.title": "الموافقة",
    "consent.acknowledge": "قرأت هذا النص وأوافق عليه",
    "consent.recorded": "تم تسجيل إقرارك",
    "consent.draftNotice": "صياغة مبدئية لم تُعتمد بعد",
    "consent.integrityNote": "الرمز الموجود على هذا الإيصال يبيّن أن النص لم يتغيّر منذ تسجيله. وهو لا يثبت الهوية ولا يتعلق بأي أثر قانوني.",
    "consent.withdraw": "سحب الموافقة",
    "consent.withdrawConfirm": "هل تريد سحب هذه الموافقة الآن؟ لا يمكن التراجع عن ذلك، ويمكنك إعطاء موافقة جديدة لاحقًا.",
    "consent.withdrawn": "تم سحب الموافقة",
    "consent.withdrawNeedsConnection": "اتصل بالإنترنت لسحب الموافقة",
    "signature.prompt": "وقّع داخل الإطار",
    "signature.a11yLabel": "منطقة التوقيع. ارسم بإصبعك أو بقلم اللمس.",
    "signature.clear": "مسح",
    "signature.undo": "تراجع عن آخر خط",
    "signature.confirm": "تأكيد",
    "signature.cancel": "إلغاء",
    "signature.tooShort": "العلامة صغيرة جدًا. يرجى التوقيع مرة أخرى بحجم أكبر.",
    "signature.tapInstead": "أكّد بنقرة بدلًا من ذلك",
    "receipt.label": "إقرار مسجَّل",
  },
  fr: {
    "consent.title": "Consentement",
    "consent.acknowledge": "J'ai lu ce texte et je l'accepte",
    "consent.recorded": "Votre accusé a été enregistré",
    "consent.draftNotice": "Formulation provisoire, pas encore validée",
    "consent.integrityNote": "Le code de ce reçu montre que le texte n'a pas changé depuis son enregistrement. Il ne prouve pas l'identité et ne dit rien sur un effet juridique.",
    "consent.withdraw": "Retirer le consentement",
    "consent.withdrawConfirm": "Retirer ce consentement maintenant ? Cette action est définitive. Vous pourrez donner un nouveau consentement plus tard.",
    "consent.withdrawn": "Consentement retiré",
    "consent.withdrawNeedsConnection": "Connectez-vous à Internet pour retirer le consentement",
    "signature.prompt": "Signez dans le cadre",
    "signature.a11yLabel": "Zone de signature. Dessinez avec le doigt ou un stylet.",
    "signature.clear": "Effacer",
    "signature.undo": "Annuler le dernier tracé",
    "signature.confirm": "Confirmer",
    "signature.cancel": "Annuler",
    "signature.tooShort": "Le tracé est trop petit. Veuillez signer à nouveau, plus grand.",
    "signature.tapInstead": "Confirmer par un appui à la place",
    "receipt.label": "Accusé enregistré",
  },
  es: {
    "consent.title": "Consentimiento",
    "consent.acknowledge": "He leído este texto y lo acepto",
    "consent.recorded": "Se registró su conformidad",
    "consent.draftNotice": "Redacción provisional, aún no aprobada",
    "consent.integrityNote": "El código de este recibo muestra que el texto no ha cambiado desde que se registró. No prueba la identidad y no dice nada sobre efectos jurídicos.",
    "consent.withdraw": "Retirar el consentimiento",
    "consent.withdrawConfirm": "¿Retirar este consentimiento ahora? No se puede deshacer. Podrá dar un nuevo consentimiento más adelante.",
    "consent.withdrawn": "Consentimiento retirado",
    "consent.withdrawNeedsConnection": "Conéctese a Internet para retirar el consentimiento",
    "signature.prompt": "Firme dentro del recuadro",
    "signature.a11yLabel": "Zona de firma. Dibuje con el dedo o con un lápiz táctil.",
    "signature.clear": "Borrar",
    "signature.undo": "Deshacer el último trazo",
    "signature.confirm": "Confirmar",
    "signature.cancel": "Cancelar",
    "signature.tooShort": "El trazo es demasiado pequeño. Firme de nuevo, más grande.",
    "signature.tapInstead": "Confirmar con un toque en su lugar",
    "receipt.label": "Conformidad registrada",
  },
};

/** No silent fallback to another language: a missing key or an unsupported locale is an error the caller must handle. */
export function t(locale: ConsentLocale, key: SignatureStringKey): string {
  if (!isConsentLocale(locale)) return fail("LOCALE_UNSUPPORTED");
  const v = SIGNATURE_STRINGS[locale][key];
  return typeof v === "string" && v.length > 0 ? v : fail("LOCALE_UNSUPPORTED");
}

/**
 * RTL-safe geometry. Layout (labels, button order, text alignment) follows the reading direction; the drawing surface and the stored strokes never mirror.
 * Numerals in receipts and codes stay left-to-right. A drawn signature is an image of a physical movement, so it is never flipped.
 */
export interface LayoutHints { direction: "rtl" | "ltr"; textAlign: "start"; mirrorSurface: false; mirrorStoredStrokes: false; codesAndNumeralsDirection: "ltr"; primaryActionSide: "end" }
export const layoutHints = (locale: ConsentLocale): LayoutHints => {
  if (!isConsentLocale(locale)) return fail("LOCALE_UNSUPPORTED");
  return { direction: isRtl(locale) ? "rtl" : "ltr", textAlign: "start", mirrorSurface: false, mirrorStoredStrokes: false, codesAndNumeralsDirection: "ltr", primaryActionSide: "end" };
};
export { CONSENT_LOCALES };
