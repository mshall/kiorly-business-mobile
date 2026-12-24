import type { BiometricsLocale, BiometricsStringKey } from "./i18n";

/** Default wording. Apps may override through their own i18n; `{{seconds}}` is the only placeholder. */
export const BIOMETRICS_STRINGS: Readonly<Record<BiometricsLocale, Readonly<Record<BiometricsStringKey, string>>>> = {
  en: {
    "biometrics.prompt.unlock": "Unlock Kiorly", "biometrics.prompt.confirm": "Confirm it is you to change this setting",
    "biometrics.lock.title": "Kiorly is locked", "biometrics.lock.body": "Unlock with your fingerprint, face or phone passcode to continue.",
    "biometrics.lock.unlock": "Unlock", "biometrics.lock.tryAgain": "Try again", "biometrics.lock.lockedOut": "Too many attempts. Wait a moment, then try again, or sign in again.",
    "biometrics.lock.unavailable": "Phone unlock is not available any more. Sign in again to continue.", "biometrics.lock.signInAgain": "Sign in again",
    "biometrics.settings.enable": "Lock the app when I leave it", "biometrics.settings.enableHelp": "Uses your phone's own unlock. It only locks the screen on this phone.",
    "biometrics.settings.notAvailable": "Set up a fingerprint, face or passcode in your phone settings first.", "biometrics.settings.grace": "Lock after",
    "biometrics.settings.graceNow": "Immediately", "biometrics.settings.graceSeconds": "{{seconds}} seconds",
    "biometrics.stepUp.title": "Confirm this action", "biometrics.stepUp.body": "For your security, verify with your passkey or security code before continuing.",
    "biometrics.stepUp.usePasskey": "Use passkey", "biometrics.stepUp.useSecurityCode": "Use security code", "biometrics.stepUp.verifying": "Verifying…",
    "biometrics.stepUp.deviceUnlockNotEnough": "Unlocking this phone is not enough for this action. Verify with your passkey or security code.",
    "biometrics.stepUp.denied": "We could not verify you. Nothing was changed.", "biometrics.stepUp.expired": "The verification expired. Please start again.",
    "biometrics.stepUp.unavailable": "A passkey or security code is needed for this action and is not available on this phone.", "biometrics.stepUp.cancelled": "Verification cancelled. Nothing was changed.",
  },
  ar: {
    "biometrics.prompt.unlock": "افتح قفل كيورلي", "biometrics.prompt.confirm": "أكّد أنك أنت لتغيير هذا الإعداد",
    "biometrics.lock.title": "كيورلي مقفل", "biometrics.lock.body": "افتح القفل ببصمتك أو وجهك أو رمز الهاتف للمتابعة.",
    "biometrics.lock.unlock": "فتح القفل", "biometrics.lock.tryAgain": "حاول مرة أخرى", "biometrics.lock.lockedOut": "محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى أو سجّل الدخول من جديد.",
    "biometrics.lock.unavailable": "قفل الهاتف لم يعد متاحاً. سجّل الدخول من جديد للمتابعة.", "biometrics.lock.signInAgain": "تسجيل الدخول من جديد",
    "biometrics.settings.enable": "اقفل التطبيق عند مغادرته", "biometrics.settings.enableHelp": "يستخدم قفل هاتفك نفسه. يقفل الشاشة على هذا الهاتف فقط.",
    "biometrics.settings.notAvailable": "فعّل بصمة أو وجهاً أو رمزاً في إعدادات هاتفك أولاً.", "biometrics.settings.grace": "اقفل بعد",
    "biometrics.settings.graceNow": "فوراً", "biometrics.settings.graceSeconds": "{{seconds}} ثانية",
    "biometrics.stepUp.title": "أكّد هذا الإجراء", "biometrics.stepUp.body": "لحمايتك، تحقّق بمفتاح المرور أو رمز الأمان قبل المتابعة.",
    "biometrics.stepUp.usePasskey": "استخدم مفتاح المرور", "biometrics.stepUp.useSecurityCode": "استخدم رمز الأمان", "biometrics.stepUp.verifying": "جارٍ التحقق…",
    "biometrics.stepUp.deviceUnlockNotEnough": "فتح قفل الهاتف لا يكفي لهذا الإجراء. تحقّق بمفتاح المرور أو رمز الأمان.",
    "biometrics.stepUp.denied": "تعذّر التحقق منك. لم يتغيّر شيء.", "biometrics.stepUp.expired": "انتهت صلاحية التحقق. ابدأ من جديد.",
    "biometrics.stepUp.unavailable": "هذا الإجراء يحتاج مفتاح مرور أو رمز أمان وهو غير متاح على هذا الهاتف.", "biometrics.stepUp.cancelled": "أُلغي التحقق. لم يتغيّر شيء.",
  },
  fr: {
    "biometrics.prompt.unlock": "Déverrouiller Kiorly", "biometrics.prompt.confirm": "Confirmez que c'est bien vous pour modifier ce réglage",
    "biometrics.lock.title": "Kiorly est verrouillé", "biometrics.lock.body": "Déverrouillez avec votre empreinte, votre visage ou le code du téléphone pour continuer.",
    "biometrics.lock.unlock": "Déverrouiller", "biometrics.lock.tryAgain": "Réessayer", "biometrics.lock.lockedOut": "Trop de tentatives. Patientez un instant puis réessayez, ou reconnectez-vous.",
    "biometrics.lock.unavailable": "Le déverrouillage du téléphone n'est plus disponible. Reconnectez-vous pour continuer.", "biometrics.lock.signInAgain": "Se reconnecter",
    "biometrics.settings.enable": "Verrouiller l'application quand je la quitte", "biometrics.settings.enableHelp": "Utilise le déverrouillage de votre téléphone. Cela ne verrouille que l'écran sur ce téléphone.",
    "biometrics.settings.notAvailable": "Configurez d'abord une empreinte, un visage ou un code dans les réglages du téléphone.", "biometrics.settings.grace": "Verrouiller après",
    "biometrics.settings.graceNow": "Immédiatement", "biometrics.settings.graceSeconds": "{{seconds}} secondes",
    "biometrics.stepUp.title": "Confirmez cette action", "biometrics.stepUp.body": "Pour votre sécurité, vérifiez-vous avec votre clé d'accès ou votre code de sécurité avant de continuer.",
    "biometrics.stepUp.usePasskey": "Utiliser la clé d'accès", "biometrics.stepUp.useSecurityCode": "Utiliser le code de sécurité", "biometrics.stepUp.verifying": "Vérification…",
    "biometrics.stepUp.deviceUnlockNotEnough": "Déverrouiller ce téléphone ne suffit pas pour cette action. Vérifiez-vous avec votre clé d'accès ou votre code de sécurité.",
    "biometrics.stepUp.denied": "Nous n'avons pas pu vous vérifier. Rien n'a été modifié.", "biometrics.stepUp.expired": "La vérification a expiré. Veuillez recommencer.",
    "biometrics.stepUp.unavailable": "Cette action exige une clé d'accès ou un code de sécurité, indisponible sur ce téléphone.", "biometrics.stepUp.cancelled": "Vérification annulée. Rien n'a été modifié.",
  },
  es: {
    "biometrics.prompt.unlock": "Desbloquear Kiorly", "biometrics.prompt.confirm": "Confirma que eres tú para cambiar este ajuste",
    "biometrics.lock.title": "Kiorly está bloqueado", "biometrics.lock.body": "Desbloquea con tu huella, tu rostro o el código del teléfono para continuar.",
    "biometrics.lock.unlock": "Desbloquear", "biometrics.lock.tryAgain": "Intentar de nuevo", "biometrics.lock.lockedOut": "Demasiados intentos. Espera un momento y vuelve a intentarlo, o inicia sesión de nuevo.",
    "biometrics.lock.unavailable": "El desbloqueo del teléfono ya no está disponible. Inicia sesión de nuevo para continuar.", "biometrics.lock.signInAgain": "Iniciar sesión de nuevo",
    "biometrics.settings.enable": "Bloquear la app al salir", "biometrics.settings.enableHelp": "Usa el desbloqueo de tu teléfono. Solo bloquea la pantalla en este teléfono.",
    "biometrics.settings.notAvailable": "Configura primero una huella, un rostro o un código en los ajustes del teléfono.", "biometrics.settings.grace": "Bloquear después de",
    "biometrics.settings.graceNow": "Inmediatamente", "biometrics.settings.graceSeconds": "{{seconds}} segundos",
    "biometrics.stepUp.title": "Confirma esta acción", "biometrics.stepUp.body": "Por tu seguridad, verifícate con tu llave de acceso o tu código de seguridad antes de continuar.",
    "biometrics.stepUp.usePasskey": "Usar llave de acceso", "biometrics.stepUp.useSecurityCode": "Usar código de seguridad", "biometrics.stepUp.verifying": "Verificando…",
    "biometrics.stepUp.deviceUnlockNotEnough": "Desbloquear este teléfono no basta para esta acción. Verifícate con tu llave de acceso o tu código de seguridad.",
    "biometrics.stepUp.denied": "No pudimos verificarte. No se cambió nada.", "biometrics.stepUp.expired": "La verificación caducó. Empieza de nuevo.",
    "biometrics.stepUp.unavailable": "Esta acción requiere una llave de acceso o un código de seguridad, que no están disponibles en este teléfono.", "biometrics.stepUp.cancelled": "Verificación cancelada. No se cambió nada.",
  },
};

export function biometricsText(locale: BiometricsLocale, key: BiometricsStringKey, vars?: Readonly<Record<string, string | number>>): string {
  const s = (BIOMETRICS_STRINGS[locale] ?? BIOMETRICS_STRINGS.en)[key] ?? BIOMETRICS_STRINGS.en[key];
  return vars ? s.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}
