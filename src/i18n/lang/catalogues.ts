/** Generated shape, hand-maintained: the French and Spanish catalogues of Kiorly for Business, one JSON file per source module (W2-BM-1). Order = the order of the English merge in ../index.ts (later files win a key conflict). */
import { splitHeld, type Tree } from "./critical";

import frBase from "./fr/base.json";
import fr_clinic from "./fr/clinic.json";
import fr_clinicB2b from "./fr/clinic-b2b.json";
import fr_clinicCredit from "./fr/clinic-credit.json";
import fr_clinicSettlement from "./fr/clinic-settlement.json";
import fr_clinicLabOrders from "./fr/clinic-lab-orders.json";
import fr_clinicRadiology from "./fr/clinic-radiology.json";
import fr_clinicErx from "./fr/clinic-erx.json";
import fr_clinicRegistrations from "./fr/clinic-registrations.json";
import fr_clinicIdentity from "./fr/clinic-identity.json";
import fr_qrSave from "./fr/qr-save.json";
import fr_pharmacy from "./fr/pharmacy.json";
import fr_lab from "./fr/lab.json";
import fr_pharmacyGrowth from "./fr/pharmacy-growth.json";
import fr_labGrowth from "./fr/lab-growth.json";
import fr_dental from "./fr/dental.json";
import fr_dentalProduct from "./fr/dental-product.json";
import fr_dentalWork from "./fr/dental-work.json";
import fr_status from "./fr/status.json";
import fr_verticalsMobile from "./fr/verticals-mobile.json";
import fr_deskPay from "./fr/desk-pay.json";
import fr_wcStaff from "./fr/wc-staff.json";
import fr_onboarding from "./fr/onboarding.json";
import fr_workspace from "./fr/workspace.json";
import esBase from "./es/base.json";
import es_clinic from "./es/clinic.json";
import es_clinicB2b from "./es/clinic-b2b.json";
import es_clinicCredit from "./es/clinic-credit.json";
import es_clinicSettlement from "./es/clinic-settlement.json";
import es_clinicLabOrders from "./es/clinic-lab-orders.json";
import es_clinicRadiology from "./es/clinic-radiology.json";
import es_clinicErx from "./es/clinic-erx.json";
import es_clinicRegistrations from "./es/clinic-registrations.json";
import es_clinicIdentity from "./es/clinic-identity.json";
import es_qrSave from "./es/qr-save.json";
import es_pharmacy from "./es/pharmacy.json";
import es_lab from "./es/lab.json";
import es_pharmacyGrowth from "./es/pharmacy-growth.json";
import es_labGrowth from "./es/lab-growth.json";
import es_dental from "./es/dental.json";
import es_dentalProduct from "./es/dental-product.json";
import es_dentalWork from "./es/dental-work.json";
import es_status from "./es/status.json";
import es_verticalsMobile from "./es/verticals-mobile.json";
import es_deskPay from "./es/desk-pay.json";
import es_wcStaff from "./es/wc-staff.json";
import es_onboarding from "./es/onboarding.json";
import es_workspace from "./es/workspace.json";

export interface ModuleFile { name: string; tree: Tree }
export const frFiles: ModuleFile[] = [{ name: "base", tree: frBase as Tree }, { name: "clinic", tree: fr_clinic as Tree }, { name: "clinic-b2b", tree: fr_clinicB2b as Tree }, { name: "clinic-credit", tree: fr_clinicCredit as Tree }, { name: "clinic-settlement", tree: fr_clinicSettlement as Tree }, { name: "clinic-lab-orders", tree: fr_clinicLabOrders as Tree }, { name: "clinic-radiology", tree: fr_clinicRadiology as Tree }, { name: "clinic-erx", tree: fr_clinicErx as Tree }, { name: "clinic-registrations", tree: fr_clinicRegistrations as Tree }, { name: "clinic-identity", tree: fr_clinicIdentity as Tree }, { name: "qr-save", tree: fr_qrSave as Tree }, { name: "pharmacy", tree: fr_pharmacy as Tree }, { name: "lab", tree: fr_lab as Tree }, { name: "pharmacy-growth", tree: fr_pharmacyGrowth as Tree }, { name: "lab-growth", tree: fr_labGrowth as Tree }, { name: "dental", tree: fr_dental as Tree }, { name: "dental-product", tree: fr_dentalProduct as Tree }, { name: "dental-work", tree: fr_dentalWork as Tree }, { name: "status", tree: fr_status as Tree }, { name: "verticals-mobile", tree: fr_verticalsMobile as Tree }, { name: "desk-pay", tree: fr_deskPay as Tree }, { name: "wc-staff", tree: fr_wcStaff as Tree }, { name: "onboarding", tree: fr_onboarding as Tree }, { name: "workspace", tree: fr_workspace as Tree }];
export const esFiles: ModuleFile[] = [{ name: "base", tree: esBase as Tree }, { name: "clinic", tree: es_clinic as Tree }, { name: "clinic-b2b", tree: es_clinicB2b as Tree }, { name: "clinic-credit", tree: es_clinicCredit as Tree }, { name: "clinic-settlement", tree: es_clinicSettlement as Tree }, { name: "clinic-lab-orders", tree: es_clinicLabOrders as Tree }, { name: "clinic-radiology", tree: es_clinicRadiology as Tree }, { name: "clinic-erx", tree: es_clinicErx as Tree }, { name: "clinic-registrations", tree: es_clinicRegistrations as Tree }, { name: "clinic-identity", tree: es_clinicIdentity as Tree }, { name: "qr-save", tree: es_qrSave as Tree }, { name: "pharmacy", tree: es_pharmacy as Tree }, { name: "lab", tree: es_lab as Tree }, { name: "pharmacy-growth", tree: es_pharmacyGrowth as Tree }, { name: "lab-growth", tree: es_labGrowth as Tree }, { name: "dental", tree: es_dental as Tree }, { name: "dental-product", tree: es_dentalProduct as Tree }, { name: "dental-work", tree: es_dentalWork as Tree }, { name: "status", tree: es_status as Tree }, { name: "verticals-mobile", tree: es_verticalsMobile as Tree }, { name: "desk-pay", tree: es_deskPay as Tree }, { name: "wc-staff", tree: es_wcStaff as Tree }, { name: "onboarding", tree: es_onboarding as Tree }, { name: "workspace", tree: es_workspace as Tree }];

type Dict = Record<string, unknown>;
export const merge = (...parts: Dict[]): Dict => parts.reduce((acc, p) => { for (const k of Object.keys(p)) { const a = acc[k]; const b = p[k]; acc[k] = a && b && typeof a === "object" && typeof b === "object" ? merge(a as Dict, b as Dict) : b; } return acc; }, {} as Dict);

/** Builds what i18next serves for one language: every file split into served text and held (T3, NEEDS_NATIVE_REVIEW) keys; held keys are not served. */
export function buildServed(files: ModuleFile[]): { served: Dict; held: string[]; total: number } {
  const parts: Dict[] = []; const held: string[] = []; let total = 0;
  for (const f of files) { const s = splitHeld(f.tree, f.name); parts.push(s.served as Dict); held.push(...s.held); total += countLeaves(f.tree); }
  return { served: merge(...parts), held, total };
}
export const countLeaves = (t: unknown): number => (t && typeof t === "object" ? Object.values(t as Dict).reduce<number>((n, v) => n + countLeaves(v), 0) : 1);
