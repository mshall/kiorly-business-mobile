export const HEALTH_LOCALES = ["ar", "en", "fr", "es"] as const;
export type HealthLocale = (typeof HEALTH_LOCALES)[number];

export const HEALTH_MESSAGES = {
  en: {
    "purpose.clinic_review": "{item} so you can review it with the clinic",
    "purpose.self_tracking": "{item} so you can see your own history in the app",
    "type.steps": "steps",
    "type.heart_rate": "heart rate",
    "type.resting_heart_rate": "resting heart rate",
    "type.blood_pressure": "blood pressure",
    "type.blood_glucose": "blood glucose",
    "type.oxygen_saturation": "oxygen saturation",
    "type.body_temperature": "body temperature",
    "type.weight": "weight",
    "type.height": "height",
    "type.sleep_session": "sleep",
    "status.samples": "Available samples",
    "status.no_data_or_not_permitted": "No data available here or read access was not granted",
    "status.limited": "Partial history available",
    "status.consumer_wellness": "Wellness data, not a clinical measurement",
    "status.cached_offline": "Showing cached wellness samples",
    "freshness.fresh": "Recent sample",
    "freshness.stale": "Older sample, not current",
    "freshness.never": "No sample timestamp yet",
  },
  ar: {
    "purpose.clinic_review": "{item} لمراجعتها مع العيادة",
    "purpose.self_tracking": "{item} لعرض سجلك داخل التطبيق",
    "type.steps": "خطواتك",
    "type.heart_rate": "معدل نبضك",
    "type.resting_heart_rate": "معدل النبض في الراحة",
    "type.blood_pressure": "ضغط الدم",
    "type.blood_glucose": "سكر الدم",
    "type.oxygen_saturation": "تشبع الأكسجين",
    "type.body_temperature": "درجة حرارة الجسم",
    "type.weight": "الوزن",
    "type.height": "الطول",
    "type.sleep_session": "النوم",
    "status.samples": "العينات المتاحة",
    "status.no_data_or_not_permitted": "لا توجد بيانات متاحة هنا أو لم يُمنح الإذن بالقراءة",
    "status.limited": "سجل جزئي متاح",
    "status.consumer_wellness": "بيانات عافية وليست قياسا سريريا",
    "status.cached_offline": "عرض عينات العافية المخزنة مؤقتا",
    "freshness.fresh": "عينة حديثة",
    "freshness.stale": "عينة قديمة وليست حالية",
    "freshness.never": "لا توجد عينة بوقت مسجل بعد",
  },
  fr: {
    "purpose.clinic_review": "{item} pour les examiner avec la clinique",
    "purpose.self_tracking": "{item} pour consulter votre historique dans l'application",
    "type.steps": "vos pas",
    "type.heart_rate": "votre fréquence cardiaque",
    "type.resting_heart_rate": "votre fréquence cardiaque au repos",
    "type.blood_pressure": "votre tension artérielle",
    "type.blood_glucose": "votre glycémie",
    "type.oxygen_saturation": "votre saturation en oxygène",
    "type.body_temperature": "votre température corporelle",
    "type.weight": "votre poids",
    "type.height": "votre taille",
    "type.sleep_session": "votre sommeil",
    "status.samples": "Données disponibles",
    "status.no_data_or_not_permitted": "Aucune donnée disponible ici ou lecture non autorisée",
    "status.limited": "Historique partiel disponible",
    "status.consumer_wellness": "Données de bien-être, pas une mesure clinique",
    "status.cached_offline": "Affichage des données de bien-être en cache",
    "freshness.fresh": "Échantillon récent",
    "freshness.stale": "Échantillon ancien, non actuel",
    "freshness.never": "Pas encore d'horodatage d'échantillon",
  },
  es: {
    "purpose.clinic_review": "{item} para revisarlos con la clínica",
    "purpose.self_tracking": "{item} para ver su historial en la aplicación",
    "type.steps": "sus pasos",
    "type.heart_rate": "su frecuencia cardíaca",
    "type.resting_heart_rate": "su frecuencia cardíaca en reposo",
    "type.blood_pressure": "su presión arterial",
    "type.blood_glucose": "su glucosa en sangre",
    "type.oxygen_saturation": "su saturación de oxígeno",
    "type.body_temperature": "su temperatura corporal",
    "type.weight": "su peso",
    "type.height": "su estatura",
    "type.sleep_session": "su sueño",
    "status.samples": "Datos disponibles",
    "status.no_data_or_not_permitted": "No hay datos disponibles aquí o no se concedió permiso de lectura",
    "status.limited": "Historial parcial disponible",
    "status.consumer_wellness": "Dato de bienestar, no una medición clínica",
    "status.cached_offline": "Mostrando datos de bienestar en caché",
    "freshness.fresh": "Muestra reciente",
    "freshness.stale": "Muestra antigua, no actual",
    "freshness.never": "Sin hora de muestra todavía",
  },
} as const;

export type HealthMessageKey = keyof (typeof HEALTH_MESSAGES)["en"];
export const HEALTH_MESSAGE_KEYS = Object.freeze(Object.keys(HEALTH_MESSAGES.en)) as readonly HealthMessageKey[];

/** Native-speaker review is founder-held for all four languages of this new package (discovery section 7). */
export const HEALTH_STRING_REVIEW_STATUS = Object.freeze({
  ar: "MACHINE_DRAFT",
  en: "MACHINE_DRAFT",
  fr: "MACHINE_DRAFT",
  es: "MACHINE_DRAFT",
});

export function healthMessage(locale: string, key: HealthMessageKey): string {
  const table: Record<string, string> | undefined = (HEALTH_MESSAGES as Record<string, Record<string, string>>)[locale];
  return table?.[key] ?? HEALTH_MESSAGES.en[key];
}
