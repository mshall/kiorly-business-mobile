export interface ProviderPayLabels {
  readonly title: string;
  readonly subtitle: string;
  readonly menuHint: string;
  readonly previewBadge: string;
  readonly previewBanner: string;
  readonly notIntegratedBanner: string;
  readonly flagOffText: string;
  readonly linkExisting: string;
  readonly gateTitle: string;
  readonly gateActive: string;
  readonly gateInactive: string;
  readonly gateActiveNote: string;
  readonly gateInactiveNote: string;
  readonly bucketAvail: string;
  readonly bucketPending: string;
  readonly bucketReserved: string;
  readonly bucketHeld: string;
  readonly bucketNegative: string;
  readonly bucketInTransit: string;
  readonly payoutsTitle: string;
  readonly grossCol: string;
  readonly deductionCol: string;
  readonly netCol: string;
  readonly consistentLabel: string;
  readonly mismatchLabel: string;
  readonly recoveriesTitle: string;
  readonly remainingCol: string;
  readonly installmentCol: string;
  readonly stateScheduled: string;
  readonly statePaused: string;
  readonly holdsTitle: string;
  readonly holdsNote: string;
  readonly statusLabel: string;
  readonly holdStActive: string;
  readonly holdStReview: string;
  readonly legalStateLabel: string;
  readonly noticeValidated: string;
  readonly noticeUnvalidated: string;
  readonly classLabel: string;
  readonly classDispute: string;
  readonly classRule: string;
  readonly classTiming: string;
  readonly reasonLabel: string;
  readonly reasonDocs: string;
  readonly reasonCheck: string;
  readonly reasonWindow: string;
  readonly notShown: string;
  readonly statementsTitle: string;
  readonly downloadAction: string;
  readonly emptyText: string;
  readonly disputeTitle: string;
  readonly appealTitle: string;
  readonly subjectLabel: string;
  readonly subjectPlaceholder: string;
  readonly optDuplicate: string;
  readonly optAmountDiff: string;
  readonly optOther: string;
  readonly optHoldReview: string;
  readonly optTimingReview: string;
  readonly submitDispute: string;
  readonly submitAppeal: string;
  readonly actionNotIntegrated: string;
  readonly actionSuccess: string;
  readonly actionFailed: string;
  readonly errorRef: string;
  readonly errorReason: string;
  readonly threadTitle: string;
  readonly threadNote: string;
  readonly authorProvider: string;
  readonly authorOps: string;
  readonly msgUpdate: string;
  readonly msgDocs: string;
  readonly msgCase: string;
}

export type LabelKey = keyof ProviderPayLabels;

/** All strings MACHINE_DRAFT pending human review (founder-gated). */
export const PROVIDER_PAY_LABELS: Readonly<Record<"ar" | "en" | "fr" | "es", ProviderPayLabels>> = Object.freeze({
  en: Object.freeze({
    title: "Balance and recovery overview",
    subtitle: "Your organisation balances, payouts, recovery schedule, holds, statements and support requests.",
    menuHint: "View balances, recovery schedule, holds and support requests",
    previewBadge: "Synthetic preview",
    previewBanner: "Synthetic preview data shown. Real service writes stay blocked until integration.",
    notIntegratedBanner: "This view is not connected to the payment service yet. Your existing payout views still work and nothing was sent.",
    flagOffText: "This overview is switched off by its feature flag. Existing payout views and data are unchanged.",
    linkExisting: "Open the existing payout screen for current payout details",
    gateTitle: "Legal validation status",
    gateActive: "Validated",
    gateInactive: "Inactive until validated",
    gateActiveNote: "Parameters for your country are validated.",
    gateInactiveNote: "Money-moving operations stay inactive until validation is recorded for your country only.",
    bucketAvail: "Available",
    bucketPending: "Pending",
    bucketReserved: "Reserved",
    bucketHeld: "Held",
    bucketNegative: "Negative",
    bucketInTransit: "In transit",
    payoutsTitle: "Upcoming payouts",
    grossCol: "amount",
    deductionCol: "deduction",
    netCol: "net",
    consistentLabel: "figures match",
    mismatchLabel: "figures need review",
    recoveriesTitle: "Recovery schedule",
    remainingCol: "remaining",
    installmentCol: "instalment",
    stateScheduled: "scheduled",
    statePaused: "paused",
    holdsTitle: "Holds",
    holdsNote: "Class and reason appear only from a validated notice template.",
    statusLabel: "Status",
    holdStActive: "On hold",
    holdStReview: "Under review",
    legalStateLabel: "Legal state",
    noticeValidated: "Validated notice",
    noticeUnvalidated: "Neutral status",
    classLabel: "Class",
    classDispute: "Question review",
    classRule: "Terms review",
    classTiming: "Timing review",
    reasonLabel: "Reason",
    reasonDocs: "Documents under review",
    reasonCheck: "Scheduled check",
    reasonWindow: "Review window open",
    notShown: "Not shown",
    statementsTitle: "Statements",
    downloadAction: "Download statement",
    emptyText: "Nothing to show yet",
    disputeTitle: "Financial dispute",
    appealTitle: "Appeal",
    subjectLabel: "Item reference",
    subjectPlaceholder: "Enter reference",
    optDuplicate: "Repeated entry",
    optAmountDiff: "Amount difference",
    optOther: "Other reason",
    optHoldReview: "Hold review",
    optTimingReview: "Timing review",
    submitDispute: "Send dispute",
    submitAppeal: "Send appeal",
    actionNotIntegrated: "Not integrated yet: nothing was sent and nothing changed",
    actionSuccess: "Request accepted",
    actionFailed: "Request was not accepted",
    errorRef: "Enter a valid reference with letters and digits, not only digits",
    errorReason: "Choose a listed reason",
    threadTitle: "Message thread",
    threadNote: "Case messages only; live messaging is not connected in this slice.",
    authorProvider: "Your organisation",
    authorOps: "Finance support",
    msgUpdate: "Case review update recorded",
    msgDocs: "Supporting documents requested",
    msgCase: "Your case note was recorded",
  }),
  ar: Object.freeze({
    title: "نظرة الأرصدة والاسترداد",
    subtitle: "أرصدة مؤسستك ومدفوعاتك وجدول السداد والحجوزات وكشوف الحساب وطلبات الدعم.",
    menuHint: "عرض الأرصدة وجدول السداد والحجوزات وطلبات الدعم",
    previewBadge: "معاينة تجريبية",
    previewBanner: "تُعرض بيانات تجريبية. الكتابة الفعلية تبقى متوقفة حتى التكامل.",
    notIntegratedBanner: "هذه النظرة غير متصلة بخدمة الدفع بعد. عروض المدفوعات الحالية ما زالت تعمل ولم يُرسل أي شيء.",
    flagOffText: "هذه النظرة متوقفة بمفتاح الميزة. عروض المدفوعات الحالية والبيانات لم تتغير.",
    linkExisting: "افتح شاشة المدفوعات الحالية للتفاصيل",
    gateTitle: "حالة الاعتماد القانوني",
    gateActive: "معتمدة",
    gateInactive: "معطلة حتى الاعتماد",
    gateActiveNote: "معايير بلدك معتمدة.",
    gateInactiveNote: "العمليات المحركة للأموال تبقى متوقفة حتى تسجيل اعتماد بلدك فقط.",
    bucketAvail: "المتاح",
    bucketPending: "قيد المعالجة",
    bucketReserved: "محجوز مؤقتاً",
    bucketHeld: "محجوز",
    bucketNegative: "سالب",
    bucketInTransit: "قيد التحويل",
    payoutsTitle: "المدفوعات القادمة",
    grossCol: "المبلغ",
    deductionCol: "الاستقطاع",
    netCol: "الصافي",
    consistentLabel: "الأرقام متطابقة",
    mismatchLabel: "الأرقام تحتاج مراجعة",
    recoveriesTitle: "جدول السداد",
    remainingCol: "المتبقي",
    installmentCol: "القسط",
    stateScheduled: "مجدول",
    statePaused: "متوقف مؤقتاً",
    holdsTitle: "الحجوزات",
    holdsNote: "تظهر الفئة والسبب من قالب إشعار معتمد فقط.",
    statusLabel: "الحالة",
    holdStActive: "تحت الحجز",
    holdStReview: "قيد المراجعة",
    legalStateLabel: "الحالة القانونية",
    noticeValidated: "إشعار معتمد",
    noticeUnvalidated: "حالة محايدة",
    classLabel: "الفئة",
    classDispute: "مراجعة استفسار",
    classRule: "مراجعة شروط",
    classTiming: "مراجعة توقيت",
    reasonLabel: "السبب",
    reasonDocs: "مستندات قيد المراجعة",
    reasonCheck: "فحص مجدول",
    reasonWindow: "نافذة مراجعة مفتوحة",
    notShown: "غير معروض",
    statementsTitle: "كشوف الحساب",
    downloadAction: "تنزيل كشف الحساب",
    emptyText: "لا يوجد شيء لعرضه بعد",
    disputeTitle: "اعتراض مالي",
    appealTitle: "استئناف",
    subjectLabel: "مرجع العنصر",
    subjectPlaceholder: "أدخل المرجع",
    optDuplicate: "قيد مكرر",
    optAmountDiff: "فرق في المبلغ",
    optOther: "سبب آخر",
    optHoldReview: "مراجعة حجز",
    optTimingReview: "مراجعة توقيت",
    submitDispute: "إرسال الاعتراض",
    submitAppeal: "إرسال الاستئناف",
    actionNotIntegrated: "غير متكامل بعد: لم يُرسل شيء ولم يتغير شيء",
    actionSuccess: "قُبل الطلب",
    actionFailed: "لم يُقبل الطلب",
    errorRef: "أدخل مرجعاً صالحاً من الحروف والأرقام، وليس أرقاماً فقط",
    errorReason: "اختر سبباً من القائمة",
    threadTitle: "سلسلة الرسائل",
    threadNote: "رسائل الحالة فقط؛ المراسلة الحية غير متصلة في هذه المرحلة.",
    authorProvider: "مؤسستك",
    authorOps: "دعم الشؤون المالية",
    msgUpdate: "سُجل تحديث مراجعة الحالة",
    msgDocs: "طُلبت مستندات داعمة",
    msgCase: "سُجلت ملاحظتك في الحالة",
  }),
  fr: Object.freeze({
    title: "Aperçu des soldes et recouvrements",
    subtitle: "Soldes de votre organisation, versements, calendrier de recouvrement, blocages, relevés et demandes de support.",
    menuHint: "Consulter soldes, calendrier, blocages et demandes",
    previewBadge: "Aperçu synthétique",
    previewBanner: "Données synthétiques affichées. Les écritures réelles restent bloquées jusqu'à l'intégration.",
    notIntegratedBanner: "Cette vue n'est pas encore reliée au service de paiement. Vos vues de paiement actuelles fonctionnent toujours et rien n'a été envoyé.",
    flagOffText: "Cette vue est désactivée par son commutateur. Les vues et données de paiement existantes sont inchangées.",
    linkExisting: "Ouvrir l'écran de paiement existant",
    gateTitle: "Statut de validation légale",
    gateActive: "Validé",
    gateInactive: "Inactif jusqu'à validation",
    gateActiveNote: "Les paramètres de votre pays sont validés.",
    gateInactiveNote: "Les opérations financières restent inactives jusqu'à validation de votre pays uniquement.",
    bucketAvail: "Disponible",
    bucketPending: "En attente",
    bucketReserved: "Réservé",
    bucketHeld: "Bloqué",
    bucketNegative: "Négatif",
    bucketInTransit: "En transit",
    payoutsTitle: "Versements à venir",
    grossCol: "montant",
    deductionCol: "retenue",
    netCol: "net",
    consistentLabel: "chiffres cohérents",
    mismatchLabel: "chiffres à revoir",
    recoveriesTitle: "Calendrier de recouvrement",
    remainingCol: "reste",
    installmentCol: "échéance",
    stateScheduled: "planifié",
    statePaused: "en pause",
    holdsTitle: "Blocages",
    holdsNote: "La classe et le motif viennent uniquement d'un modèle validé.",
    statusLabel: "Statut",
    holdStActive: "Bloqué",
    holdStReview: "En revue",
    legalStateLabel: "Statut légal",
    noticeValidated: "Avis validé",
    noticeUnvalidated: "Statut neutre",
    classLabel: "Classe",
    classDispute: "Revue de question",
    classRule: "Revue de conditions",
    classTiming: "Revue de délai",
    reasonLabel: "Motif",
    reasonDocs: "Documents en revue",
    reasonCheck: "Contrôle planifié",
    reasonWindow: "Fenêtre de revue ouverte",
    notShown: "Non affiché",
    statementsTitle: "Relevés",
    downloadAction: "Télécharger le relevé",
    emptyText: "Rien à afficher pour le moment",
    disputeTitle: "Contestation financière",
    appealTitle: "Recours",
    subjectLabel: "Référence de l'élément",
    subjectPlaceholder: "Saisir la référence",
    optDuplicate: "Écriture répétée",
    optAmountDiff: "Écart de montant",
    optOther: "Autre motif",
    optHoldReview: "Revue de blocage",
    optTimingReview: "Revue de délai",
    submitDispute: "Envoyer la contestation",
    submitAppeal: "Envoyer le recours",
    actionNotIntegrated: "Pas encore intégré : rien n'a été envoyé ni modifié",
    actionSuccess: "Demande acceptée",
    actionFailed: "Demande non acceptée",
    errorRef: "Saisissez une référence valide avec lettres et chiffres, pas uniquement des chiffres",
    errorReason: "Choisissez un motif proposé",
    threadTitle: "Fil de messages",
    threadNote: "Messages du dossier uniquement ; messagerie en direct non connectée ici.",
    authorProvider: "Votre organisation",
    authorOps: "Support financier",
    msgUpdate: "Mise à jour du dossier enregistrée",
    msgDocs: "Documents justificatifs demandés",
    msgCase: "Votre note de dossier a été enregistrée",
  }),
  es: Object.freeze({
    title: "Resumen de saldos y recuperación",
    subtitle: "Saldos de su organización, pagos, calendario de recuperación, bloqueos, estados de cuenta y solicitudes de soporte.",
    menuHint: "Ver saldos, calendario, bloqueos y solicitudes",
    previewBadge: "Vista previa sintética",
    previewBanner: "Datos sintéticos mostrados. Las escrituras reales siguen bloqueadas hasta la integración.",
    notIntegratedBanner: "Esta vista aún no está conectada al servicio de pago. Sus vistas de pago actuales funcionan y no se envió nada.",
    flagOffText: "Esta vista está desactivada por su interruptor. Las vistas y datos de pago existentes no cambian.",
    linkExisting: "Abrir la pantalla de pagos existente",
    gateTitle: "Estado de validación legal",
    gateActive: "Validado",
    gateInactive: "Inactivo hasta validar",
    gateActiveNote: "Los parámetros de su país están validados.",
    gateInactiveNote: "Las operaciones con dinero siguen inactivas hasta registrar validación de su país únicamente.",
    bucketAvail: "Disponible",
    bucketPending: "Pendiente",
    bucketReserved: "Reservado",
    bucketHeld: "Bloqueado",
    bucketNegative: "Negativo",
    bucketInTransit: "En tránsito",
    payoutsTitle: "Pagos próximos",
    grossCol: "importe",
    deductionCol: "deducción",
    netCol: "neto",
    consistentLabel: "cifras coherentes",
    mismatchLabel: "cifras por revisar",
    recoveriesTitle: "Calendario de recuperación",
    remainingCol: "pendiente",
    installmentCol: "cuota",
    stateScheduled: "programado",
    statePaused: "en pausa",
    holdsTitle: "Bloqueos",
    holdsNote: "La clase y el motivo solo provienen de una plantilla validada.",
    statusLabel: "Estado",
    holdStActive: "Bloqueado",
    holdStReview: "En revisión",
    legalStateLabel: "Estado legal",
    noticeValidated: "Aviso validado",
    noticeUnvalidated: "Estado neutral",
    classLabel: "Clase",
    classDispute: "Revisión de consulta",
    classRule: "Revisión de condiciones",
    classTiming: "Revisión de plazo",
    reasonLabel: "Motivo",
    reasonDocs: "Documentos en revisión",
    reasonCheck: "Comprobación programada",
    reasonWindow: "Ventana de revisión abierta",
    notShown: "No mostrado",
    statementsTitle: "Estados de cuenta",
    downloadAction: "Descargar estado",
    emptyText: "Nada que mostrar todavía",
    disputeTitle: "Disputa financiera",
    appealTitle: "Apelación",
    subjectLabel: "Referencia del elemento",
    subjectPlaceholder: "Introduzca referencia",
    optDuplicate: "Asiento repetido",
    optAmountDiff: "Diferencia de importe",
    optOther: "Otro motivo",
    optHoldReview: "Revisión de bloqueo",
    optTimingReview: "Revisión de plazo",
    submitDispute: "Enviar disputa",
    submitAppeal: "Enviar apelación",
    actionNotIntegrated: "Aún no integrado: no se envió ni cambió nada",
    actionSuccess: "Solicitud aceptada",
    actionFailed: "Solicitud no aceptada",
    errorRef: "Introduzca una referencia válida con letras y números, no solo números",
    errorReason: "Elija un motivo de la lista",
    threadTitle: "Hilo de mensajes",
    threadNote: "Solo mensajes del expediente; mensajería en vivo no conectada en esta fase.",
    authorProvider: "Su organización",
    authorOps: "Soporte financiero",
    msgUpdate: "Actualización del caso registrada",
    msgDocs: "Documentos solicitados",
    msgCase: "Su nota del caso fue registrada",
  }),
});

export const PROVIDER_PAY_LABELS_REVIEW_STATUS: Record<"ar" | "en" | "fr" | "es", "MACHINE_DRAFT"> = Object.freeze({
  ar: "MACHINE_DRAFT", en: "MACHINE_DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT",
});

export function providerPayLabels(locale: string): ProviderPayLabels {
  const base = (locale || "en").slice(0, 2).toLowerCase();
  return PROVIDER_PAY_LABELS[base as keyof typeof PROVIDER_PAY_LABELS] ?? PROVIDER_PAY_LABELS.en;
}
