export const MEDICAL_DEVICES_LOCALES = ["ar", "en", "fr", "es"] as const;
export type MedicalDevicesLocale = (typeof MEDICAL_DEVICES_LOCALES)[number];

export const MEDICAL_DEVICES_STRING_REVIEW_STATUS = "MACHINE_DRAFT" as const;

export const MEDICAL_DEVICES_MESSAGE_KEYS = [
  "medical_devices.permission_purpose",
  "medical_devices.manual_entry_fallback",
  "medical_devices.confirm_identity_and_value",
] as const;
export type MedicalDevicesMessageKey = (typeof MEDICAL_DEVICES_MESSAGE_KEYS)[number];

type MessageTable = Readonly<Record<MedicalDevicesMessageKey, Readonly<Record<MedicalDevicesLocale, string>>>>;

export const MEDICAL_DEVICES_MESSAGES: MessageTable = Object.freeze({
  "medical_devices.permission_purpose": Object.freeze({
    ar: "يُستخدم بلوتوث لقراءة القياسات من جهازك الطبي فقط عند طلبك، ويمكنك الإدخال اليدوي في أي وقت.",
    en: "Bluetooth is used to read measurements from your medical device only when you ask, and manual entry is always available.",
    fr: "Le Bluetooth sert à lire les mesures de votre appareil médical uniquement à votre demande ; la saisie manuelle reste toujours possible.",
    es: "Bluetooth se usa para leer mediciones de tu dispositivo médico solo cuando lo solicitas, y la entrada manual siempre está disponible.",
  }),
  "medical_devices.manual_entry_fallback": Object.freeze({
    ar: "تعذر الاتصال بالجهاز. يمكنك إدخال القيمة يدوياً ومتابعة الرعاية دون انتظار.",
    en: "Could not connect to the device. You can enter the value manually and continue care without waiting.",
    fr: "Connexion à l'appareil impossible. Vous pouvez saisir la valeur manuellement et poursuivre les soins sans attendre.",
    es: "No se pudo conectar con el dispositivo. Puedes introducir el valor manualmente y continuar la atención sin esperar.",
  }),
  "medical_devices.confirm_identity_and_value": Object.freeze({
    ar: "تحقق من هوية المريض ومن قيمة القياس قبل حفظها في السجل.",
    en: "Confirm the patient identity and the measured value before saving to the record.",
    fr: "Vérifiez l'identité du patient et la valeur mesurée avant d'enregistrer dans le dossier.",
    es: "Confirma la identidad del paciente y el valor medido antes de guardarlo en la historia.",
  }),
});

export function medicalDevicesMessage(locale: MedicalDevicesLocale, key: MedicalDevicesMessageKey): string {
  return MEDICAL_DEVICES_MESSAGES[key][locale];
}
