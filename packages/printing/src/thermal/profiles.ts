import { mmToPt } from "../pdf/builder";
import { THERMAL_COLUMNS, type ThermalPaper } from "./columns";

/** Paper and label registry. Widths are the PAPER, printable widths are what a standard 203 dpi head can reach (58 mm: 48 mm, 80 mm: 72 mm). */
export const PAPER_IDS = ["thermal-58", "thermal-80", "a4"] as const;
export type PaperId = (typeof PAPER_IDS)[number];

export type PaperProfile = {
  id: PaperId;
  kind: "thermal" | "sheet";
  widthMm: number;
  /** null for a roll: the strip grows with the content. */
  heightMm: number | null;
  printableWidthMm: number;
  dpi: number;
  /** Printable dots across at `dpi` (thermal only). */
  printableDots: number | null;
  /** Characters per line for fixed-width text receipts (thermal only). */
  columns: { A: number; B: number } | null;
  /** Page format name understood by the PDF renderer. */
  pdfFormat: "THERMAL_58" | "THERMAL_80" | "A4";
};

export const PAPER_PROFILES: Readonly<Record<PaperId, PaperProfile>> = {
  "thermal-58": { id: "thermal-58", kind: "thermal", widthMm: 58, heightMm: null, printableWidthMm: 48, dpi: 203, printableDots: 384, columns: THERMAL_COLUMNS["58mm"], pdfFormat: "THERMAL_58" },
  "thermal-80": { id: "thermal-80", kind: "thermal", widthMm: 80, heightMm: null, printableWidthMm: 72, dpi: 203, printableDots: 576, columns: THERMAL_COLUMNS["80mm"], pdfFormat: "THERMAL_80" },
  a4: { id: "a4", kind: "sheet", widthMm: 210, heightMm: 297, printableWidthMm: 192, dpi: 300, printableDots: null, columns: null, pdfFormat: "A4" },
};

export function paperProfile(id: string): PaperProfile {
  const p = (PAPER_PROFILES as Record<string, PaperProfile | undefined>)[id];
  if (!p) throw new RangeError(`unknown paper: ${id}`);
  return p;
}
export const thermalPaperOf = (id: PaperId): ThermalPaper => (id === "thermal-58" ? "58mm" : "80mm");

/**
 * Label stock sizes (die-cut or continuous rolls) common for shelf, specimen and dispensing labels. Sizes are nominal stock sizes; fit on a given printer
 * is UNVERIFIED until a device report exists. The PDF page is the label itself with a 2 mm margin, one page per label.
 */
export const LABEL_SIZES = {
  "label-40x30": { id: "label-40x30", widthMm: 40, heightMm: 30 },
  "label-50x30": { id: "label-50x30", widthMm: 50, heightMm: 30 },
  "label-58x40": { id: "label-58x40", widthMm: 58, heightMm: 40 },
  "label-80x50": { id: "label-80x50", widthMm: 80, heightMm: 50 },
  "label-100x50": { id: "label-100x50", widthMm: 100, heightMm: 50 },
} as const;
export type LabelSizeId = keyof typeof LABEL_SIZES;
export const LABEL_MARGIN_MM = 2;

export function labelPageSpec(id: LabelSizeId) {
  const l = LABEL_SIZES[id];
  return { widthPt: mmToPt(l.widthMm), heightPt: mmToPt(l.heightMm), marginPt: mmToPt(LABEL_MARGIN_MM) };
}

/** 80 mm receipt printer models known to the Clinic (UX-04). Registry data only: no hardware evidence is claimed for either model. */
export const THERMAL_PRINTER_PROFILES = {
  "epson-tm-t20iii": { id: "epson-tm-t20iii", nameEn: "Epson TM-T20III", nameAr: "إبسون TM-T20III", paperWidthMm: 80, pdfWidthPt: 226.77, density: "normal" as const },
  "star-tsp143iii": { id: "star-tsp143iii", nameEn: "Star TSP143III", nameAr: "ستار TSP143III", paperWidthMm: 80, pdfWidthPt: 226.77, density: "normal" as const },
} as const;
export type ThermalPrinterProfileId = keyof typeof THERMAL_PRINTER_PROFILES;
export const listThermalPrinterProfiles = () => Object.values(THERMAL_PRINTER_PROFILES);
export function resolveThermalProfile(id?: string | null) {
  return id && id in THERMAL_PRINTER_PROFILES ? THERMAL_PRINTER_PROFILES[id as ThermalPrinterProfileId] : THERMAL_PRINTER_PROFILES["epson-tm-t20iii"];
}
