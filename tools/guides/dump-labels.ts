// Dumps the shipped UI labels of Kiorly for Business (ar, en, fr, es) as JSON on stdout.
// Mirrors src/i18n/index.ts without the React Native imports. Run via tools/guides/dump-labels.sh.
import en from "../../src/i18n/locales/en.json";
import ar from "../../src/i18n/locales/ar.json";
import { clinicStrings } from "../../src/i18n/modules/clinic";
import { clinicB2bStrings } from "../../src/i18n/modules/clinic-b2b";
import { clinicCreditStrings } from "../../src/i18n/modules/clinic-credit";
import { clinicSettlementStrings } from "../../src/i18n/modules/clinic-settlement";
import { clinicLabOrderStrings } from "../../src/i18n/modules/clinic-lab-orders";
import { clinicRadiologyStrings } from "../../src/i18n/modules/clinic-radiology";
import { clinicErxStrings } from "../../src/i18n/modules/clinic-erx";
import { clinicRegistrationStrings } from "../../src/i18n/modules/clinic-registrations";
import { clinicIdentityStrings } from "../../src/i18n/modules/clinic-identity";
import { verticalsMobileStrings } from "../../src/i18n/modules/verticals-mobile";
import { deskPayStrings } from "../../src/i18n/modules/desk-pay";
import { qrSaveStrings } from "../../src/i18n/modules/qr-save";
import { pharmacyStrings } from "../../src/i18n/modules/pharmacy";
import { wcStaffStrings } from "../../src/i18n/modules/wc-staff";
import { onboardingStrings } from "../../src/i18n/modules/onboarding";
import { labStrings } from "../../src/i18n/modules/lab";
import { pharmacyGrowthStrings } from "../../src/i18n/modules/pharmacy-growth";
import { labGrowthStrings } from "../../src/i18n/modules/lab-growth";
import { dentalStrings } from "../../src/i18n/modules/dental";
import { dentalProductStrings } from "../../src/i18n/modules/dental-product";
import { dentalWorkStrings } from "../../src/i18n/modules/dental-work";
import { statusStrings } from "../../src/i18n/modules/status";
import { workspaceStrings } from "../../src/i18n/modules/workspace";
import { buildServed, frFiles, esFiles, merge } from "../../src/i18n/lang/catalogues";

type Dict = Record<string, unknown>;
const bundles = [clinicStrings, clinicB2bStrings, clinicCreditStrings, clinicSettlementStrings, clinicLabOrderStrings, clinicRadiologyStrings, clinicErxStrings, clinicRegistrationStrings, clinicIdentityStrings, qrSaveStrings, pharmacyStrings, labStrings, pharmacyGrowthStrings, labGrowthStrings, dentalStrings, dentalProductStrings, dentalWorkStrings, statusStrings, verticalsMobileStrings, deskPayStrings, wcStaffStrings, onboardingStrings, workspaceStrings] as Array<{ en: Dict; ar: Dict }>;
const flat = (o: unknown, p = "", out: Record<string, string> = {}): Record<string, string> => {
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o as Dict)) flat(v, p ? `${p}.${k}` : k, out); else out[p] = String(o);
  return out;
};
const fr = buildServed(frFiles), es = buildServed(esFiles);
const res = {
  en: flat(merge(en as Dict, ...bundles.map((b) => b.en))),
  ar: flat(merge(ar as Dict, ...bundles.map((b) => b.ar))),
  fr: flat(fr.served), es: flat(es.served),
  _held: { fr: fr.held, es: es.held },
};
process.stdout.write(JSON.stringify(res));
