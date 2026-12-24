import type { PrintLocale } from "../locale";

type L = Record<PrintLocale, string>;

/**
 * Thermal receipt wording in four languages. Arabic and English are the Clinic strings unchanged (hash-pinned there). French and Spanish are MACHINE_DRAFT
 * and financial, so a native review is queued with the Clinic's (critical-keys.json, pharmacy-receipts / clinic-api); lines stay short enough for 32 columns.
 * `duplicate` is new here (MACHINE_DRAFT too): printed when a copy may be a second copy of paper that already came out.
 */
export const LABELS = {
  queueTicket: { ar: "رقم الانتظار", en: "Queue ticket", fr: "Ticket de file d’attente", es: "Turno de espera" },
  paymentReceipt: { ar: "إيصال دفع", en: "Payment receipt", fr: "Reçu de paiement", es: "Recibo de pago" },
  total: { ar: "الإجمالي", en: "Total", fr: "Total", es: "Total" },
  method: { ar: "الطريقة", en: "Method", fr: "Mode", es: "Método" },
  duplicate: { ar: "نسخة مكررة", en: "Duplicate copy", fr: "Copie duplicata", es: "Copia duplicada" },
} as const satisfies Record<string, L>;
