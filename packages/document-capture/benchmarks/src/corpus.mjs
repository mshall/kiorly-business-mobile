/**
 * Synthetic text for the fixtures. Every sentence is generated from templates with invented clinical-flavoured content.
 * No real person, patient, clinic or record is represented. Arabic sentences are fully vowelled (tashkeel) on purpose.
 */
import { rng } from "./prng.mjs";

const AR_INDIC = "٠١٢٣٤٥٦٧٨٩";
/** Remove tashkeel (most real Arabic documents are not vowelled). */
export const stripTashkeel = (s) => s.replace(/[\u064B-\u065F\u0670]/g, "");
export const toArabicIndic = (s) => String(s).replace(/[0-9]/g, (d) => AR_INDIC[Number(d)]);

const SLOTS = {
  en: {
    sym: ["a persistent headache", "a dry cough", "mild abdominal pain", "recurrent dizziness", "shortness of breath on exertion", "a low-grade fever"],
    drug: ["Paracetamol 500 mg", "Amoxicillin 250 mg", "Ibuprofen 400 mg", "Omeprazole 20 mg", "Metformin 850 mg"],
    finding: ["a clear chest on auscultation", "a soft and non-tender abdomen", "no peripheral oedema", "normal heart sounds"],
    test: ["the full blood count", "the fasting glucose", "the liver panel", "the renal profile"],
  },
  fr: {
    sym: ["des maux de tête persistants", "une toux sèche", "des douleurs abdominales légères", "des vertiges récurrents", "un essoufflement à l'effort", "une fièvre modérée"],
    drug: ["Paracétamol 500 mg", "Amoxicilline 250 mg", "Ibuprofène 400 mg", "Oméprazole 20 mg", "Metformine 850 mg"],
    finding: ["un thorax clair à l'auscultation", "un abdomen souple et indolore", "l'absence d'œdème périphérique", "des bruits du cœur normaux"],
    test: ["la numération sanguine", "la glycémie à jeun", "le bilan hépatique", "le bilan rénal"],
  },
  es: {
    sym: ["dolor de cabeza persistente", "tos seca", "dolor abdominal leve", "mareos recurrentes", "falta de aire al hacer esfuerzo", "fiebre moderada"],
    drug: ["Paracetamol 500 mg", "Amoxicilina 250 mg", "Ibuprofeno 400 mg", "Omeprazol 20 mg", "Metformina 850 mg"],
    finding: ["tórax limpio a la auscultación", "abdomen blando y no doloroso", "ausencia de edema periférico", "ruidos cardíacos normales"],
    test: ["el hemograma completo", "la glucemia en ayunas", "el perfil hepático", "el perfil renal"],
  },
  ar: {
    sym: ["صُدَاعٍ مُسْتَمِرٍّ", "سُعَالٍ جَافٍّ", "أَلَمٍ خَفِيفٍ فِي الْبَطْنِ", "دُوَارٍ مُتَكَرِّرٍ", "ضِيقٍ فِي التَّنَفُّسِ", "حُمَّى خَفِيفَةٍ"],
    drug: ["Paracetamol 500 mg", "Amoxicillin 250 mg", "Ibuprofen 400 mg", "Omeprazole 20 mg"],
    finding: ["الصَّدْرُ سَلِيمٌ", "الْبَطْنُ لَيِّنٌ وَغَيْرُ مُؤْلِمٍ", "لَا يُوجَدُ وَرَمٌ فِي الْأَطْرَافِ", "أَصْوَاتُ الْقَلْبِ طَبِيعِيَّةٌ"],
    test: ["صُورَةِ الدَّمِ الْكَامِلَةِ", "سُكَّرِ الدَّمِ الصَّائِمِ", "وَظَائِفِ الْكَبِدِ", "وَظَائِفِ الْكُلَى"],
  },
};

const TEMPLATES = {
  en: [
    (r, s) => `The patient reports ${r.pick(s.sym)} for ${r.int(9) + 2} days and has taken ${r.pick(s.drug)} twice daily.`,
    (r, s) => `Examination shows ${r.pick(s.finding)}; blood pressure ${110 + r.int(30)}/${70 + r.int(20)} mmHg, pulse ${60 + r.int(30)} per minute.`,
    (r, s) => `Follow up in ${r.int(5) + 2} weeks, repeat ${r.pick(s.test)} and continue ${r.pick(s.drug)} as prescribed.`,
    (r) => `No known drug allergies. Temperature ${(36 + r() * 1.8).toFixed(1)} degrees Celsius, weight ${50 + r.int(50)} kg.`,
  ],
  fr: [
    (r, s) => `Le patient signale ${r.pick(s.sym)} depuis ${r.int(9) + 2} jours et prend ${r.pick(s.drug)} deux fois par jour.`,
    (r, s) => `L'examen montre ${r.pick(s.finding)} ; tension artérielle ${110 + r.int(30)}/${70 + r.int(20)} mmHg, pouls ${60 + r.int(30)} par minute.`,
    (r, s) => `Contrôle dans ${r.int(5) + 2} semaines, répéter ${r.pick(s.test)} et poursuivre ${r.pick(s.drug)} selon l'ordonnance.`,
    (r) => `Aucune allergie médicamenteuse connue. Température ${(36 + r() * 1.8).toFixed(1)} degrés Celsius, poids ${50 + r.int(50)} kg.`,
  ],
  es: [
    (r, s) => `El paciente refiere ${r.pick(s.sym)} desde hace ${r.int(9) + 2} días y toma ${r.pick(s.drug)} dos veces al día.`,
    (r, s) => `La exploración muestra ${r.pick(s.finding)}; presión arterial ${110 + r.int(30)}/${70 + r.int(20)} mmHg, pulso ${60 + r.int(30)} por minuto.`,
    (r, s) => `Control en ${r.int(5) + 2} semanas, repetir ${r.pick(s.test)} y continuar ${r.pick(s.drug)} según la receta.`,
    (r) => `Sin alergias medicamentosas conocidas. Temperatura ${(36 + r() * 1.8).toFixed(1)} grados Celsius, peso ${50 + r.int(50)} kg.`,
  ],
  ar: [
    (r, s) => `يَشْكُو الْمَرِيضُ مِنْ ${r.pick(s.sym)} مُنْذُ ${toArabicIndic(r.int(9) + 2)} أَيَّامٍ.`,
    (r, s) => `عِنْدَ الْفَحْصِ: ${r.pick(s.finding)}، وَضَغْطُ الدَّمِ ${toArabicIndic(110 + r.int(30))}/${toArabicIndic(70 + r.int(20))} مِلِّيمِتْرِ زِئْبَقٍ.`,
    (r, s) => `يُنْصَحُ بِالْمُتَابَعَةِ بَعْدَ ${toArabicIndic(r.int(5) + 2)} أَسَابِيعَ وَإِعَادَةِ ${r.pick(s.test)}.`,
    () => "لَا تُوجَدُ حَسَاسِيَّةٌ دَوَائِيَّةٌ مَعْرُوفَةٌ لَدَى الْمَرِيضِ.",
  ],
  // Arabic prose with Latin drug names and western digits: mixed direction.
  "ar-mixed": [
    (r, s) => `يُوصَفُ ${r.pick(s.drug)} مَرَّتَيْنِ يَوْمِيًّا لِمُدَّةِ ${r.int(9) + 3} أَيَّامٍ.`,
    (r) => `ضَغْطُ الدَّمِ ${110 + r.int(30)}/${70 + r.int(20)} mmHg وَالنَّبْضُ ${60 + r.int(30)} bpm.`,
    (r, s) => `نَتِيجَةُ ${r.pick(s.test)} مَقْبُولَةٌ وَتُعَادُ بَعْدَ ${r.int(5) + 2} أَسَابِيعَ.`,
  ],
};

/** n lines of body text in `lang` (en, fr, es, ar, ar-mixed), each at most maxChars characters. */
export function bodyLines(lang, n, seed, maxChars = 92) {
  const r = rng(seed);
  const plain = lang === "ar-plain" || lang === "ar-mixed";
  const slots = SLOTS[lang === "ar-mixed" || lang === "ar-plain" ? "ar" : lang];
  const tpls = TEMPLATES[lang === "ar-plain" ? "ar" : lang];
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 20) {
    const raw = tpls[r.int(tpls.length)](r, slots);
    const line = plain ? stripTashkeel(raw) : raw;
    if (line.length <= maxChars) out.push(line);
  }
  return out;
}

/** Lab-table content with decimals and units (all invented). Returns rows of [test, value, unit, range, flag]. */
const LAB = {
  en: [["Glucose, fasting", 4.0, 7.0, "mmol/L", 1], ["Haemoglobin", 11.5, 16.5, "g/dL", 1], ["Leukocytes", 4.0, 11.0, "×10³/µL", 1], ["Platelets", 150, 400, "×10³/µL", 0], ["Creatinine", 0.6, 1.3, "mg/dL", 2], ["Urea", 15, 45, "mg/dL", 0], ["ALT", 7, 40, "U/L", 0], ["AST", 10, 40, "U/L", 0], ["Total bilirubin", 0.2, 1.2, "mg/dL", 1], ["Sodium", 135, 145, "mmol/L", 0], ["Potassium", 3.5, 5.1, "mmol/L", 1], ["Calcium", 8.5, 10.5, "mg/dL", 1], ["Cholesterol, total", 120, 200, "mg/dL", 0], ["Triglycerides", 50, 150, "mg/dL", 0], ["HbA1c", 4.0, 5.6, "%", 1], ["CRP", 0.0, 5.0, "mg/L", 1], ["TSH", 0.4, 4.0, "mIU/L", 2], ["Ferritin", 20, 250, "µg/L", 0], ["Uric acid", 3.5, 7.2, "mg/dL", 1], ["Albumin", 3.5, 5.0, "g/dL", 1]],
  fr: [["Glycémie à jeun", 4.0, 7.0, "mmol/L", 1], ["Hémoglobine", 11.5, 16.5, "g/dL", 1], ["Leucocytes", 4.0, 11.0, "×10³/µL", 1], ["Plaquettes", 150, 400, "×10³/µL", 0], ["Créatinine", 0.6, 1.3, "mg/dL", 2], ["Urée", 15, 45, "mg/dL", 0], ["ALAT", 7, 40, "U/L", 0], ["ASAT", 10, 40, "U/L", 0], ["Bilirubine totale", 0.2, 1.2, "mg/dL", 1], ["Sodium", 135, 145, "mmol/L", 0], ["Potassium", 3.5, 5.1, "mmol/L", 1], ["Calcium", 8.5, 10.5, "mg/dL", 1], ["Cholestérol total", 120, 200, "mg/dL", 0], ["Triglycérides", 50, 150, "mg/dL", 0], ["HbA1c", 4.0, 5.6, "%", 1], ["CRP", 0.0, 5.0, "mg/L", 1], ["TSH", 0.4, 4.0, "mUI/L", 2], ["Ferritine", 20, 250, "µg/L", 0], ["Acide urique", 3.5, 7.2, "mg/dL", 1], ["Albumine", 3.5, 5.0, "g/dL", 1]],
  es: [["Glucosa en ayunas", 4.0, 7.0, "mmol/L", 1], ["Hemoglobina", 11.5, 16.5, "g/dL", 1], ["Leucocitos", 4.0, 11.0, "×10³/µL", 1], ["Plaquetas", 150, 400, "×10³/µL", 0], ["Creatinina", 0.6, 1.3, "mg/dL", 2], ["Urea", 15, 45, "mg/dL", 0], ["ALT", 7, 40, "U/L", 0], ["AST", 10, 40, "U/L", 0], ["Bilirrubina total", 0.2, 1.2, "mg/dL", 1], ["Sodio", 135, 145, "mmol/L", 0], ["Potasio", 3.5, 5.1, "mmol/L", 1], ["Calcio", 8.5, 10.5, "mg/dL", 1], ["Colesterol total", 120, 200, "mg/dL", 0], ["Triglicéridos", 50, 150, "mg/dL", 0], ["HbA1c", 4.0, 5.6, "%", 1], ["PCR", 0.0, 5.0, "mg/L", 1], ["TSH", 0.4, 4.0, "mUI/L", 2], ["Ferritina", 20, 250, "µg/L", 0], ["Ácido úrico", 3.5, 7.2, "mg/dL", 1], ["Albúmina", 3.5, 5.0, "g/dL", 1]],
  ar: [["سُكَّرُ الدَّمِ الصَّائِمُ", 4.0, 7.0, "mmol/L", 1], ["الْهِيمُوغْلُوبِينُ", 11.5, 16.5, "g/dL", 1], ["الْكُرَيَّاتُ الْبَيْضَاءُ", 4.0, 11.0, "×10³/µL", 1], ["الصَّفَائِحُ الدَّمَوِيَّةُ", 150, 400, "×10³/µL", 0], ["الْكْرِيَاتِينِينُ", 0.6, 1.3, "mg/dL", 2], ["الْيُورِيَا", 15, 45, "mg/dL", 0], ["ALT", 7, 40, "U/L", 0], ["AST", 10, 40, "U/L", 0], ["الْبِيلِيرُوبِينُ", 0.2, 1.2, "mg/dL", 1], ["الصُّودْيُومُ", 135, 145, "mmol/L", 0], ["الْبُوتَاسِيُومُ", 3.5, 5.1, "mmol/L", 1], ["الْكَالْسِيُومُ", 8.5, 10.5, "mg/dL", 1], ["الْكُولِسْتِرُولُ", 120, 200, "mg/dL", 0], ["الدُّهُونُ الثُّلَاثِيَّةُ", 50, 150, "mg/dL", 0], ["HbA1c", 4.0, 5.6, "%", 1], ["CRP", 0.0, 5.0, "mg/L", 1], ["TSH", 0.4, 4.0, "mIU/L", 2], ["الْفِرِّيتِينُ", 20, 250, "µg/L", 0], ["حَمْضُ الْيُورِيكِ", 3.5, 7.2, "mg/dL", 1], ["الْأَلْبُومِينُ", 3.5, 5.0, "g/dL", 1]],
};
export const TABLE_HEADERS = {
  en: ["Test", "Result", "Unit", "Reference range", "Flag"],
  fr: ["Analyse", "Résultat", "Unité", "Valeurs de référence", "Indic."],
  es: ["Prueba", "Resultado", "Unidad", "Rango de referencia", "Ind."],
  ar: ["التَّحْلِيلُ", "النَّتِيجَةُ", "الْوَحْدَةُ", "الْمَدَى الْمَرْجِعِيُّ", "الْعَلَامَةُ"],
};
export function labRows(lang, seed) {
  const r = rng(seed);
  const decimals = (v, ref) => (ref % 1 !== 0 || v % 1 !== 0 ? 1 : 0);
  return LAB[lang].map(([name, lo, hi, unit, dec], i) => {
    const mid = (lo + hi) / 2;
    const val = mid + (r() - 0.5) * (hi - lo) * 1.5;
    const d = dec === 2 ? 2 : decimals(lo, hi);
    const result = val.toFixed(d);
    const flag = val < lo ? "L" : val > hi ? "H" : "";
    const range = `${lo.toFixed(d)} - ${hi.toFixed(d)}`;
    return { name, result, unit, range, flag, i };
  });
}

/** Normalise OCR and ground-truth text for comparison: strip tashkeel and tatweel, Arabic-Indic digits to ASCII, collapse whitespace. */
export function normaliseForOcr(s) {
  return s
    .normalize("NFC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[٠-٩]/g, (d) => String(AR_INDIC.indexOf(d)))
    .replace(/[\u200E\u200F\u202A-\u202E]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
