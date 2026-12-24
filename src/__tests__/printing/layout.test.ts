import vectors from "./receipt-vectors.json";
import {
  LABEL_SIZES, PAPER_PROFILES, THERMAL_COLUMNS, THERMAL_PRINTER_PROFILES, columnsOf, contentHash, directionOf, expansionBudget, fitsColumns, formatDateTime, formatDecimalString,
  labelPageSpec, layoutReceiptText, localizeDigits, mmToPt, normalizeLocale, paperProfile, resolveThermalProfile, thermalColumns, toVisualLines, twoColumnLines, wrapColumns,
  PDF_PAGE_SPECS, type ReceiptDoc,
} from "../../../packages/printing/src";

describe("thermal width rules (58 mm and 80 mm)", () => {
  it("column table: 80 mm = 48 / 64, 58 mm = 32 / 42 at 203 dpi", () => {
    expect(THERMAL_COLUMNS).toEqual({ "80mm": { A: 48, B: 64 }, "58mm": { A: 32, B: 42 } });
    expect(thermalColumns("58mm")).toBe(32);
    expect(thermalColumns("80mm", "B")).toBe(64);
    expect(() => thermalColumns("100mm" as never)).toThrow(RangeError);
  });
  it("paper profiles agree with the column table and the PDF page widths", () => {
    expect(PAPER_PROFILES["thermal-80"]).toMatchObject({ widthMm: 80, printableWidthMm: 72, printableDots: 576, columns: { A: 48, B: 64 } });
    expect(PAPER_PROFILES["thermal-58"]).toMatchObject({ widthMm: 58, printableWidthMm: 48, printableDots: 384, columns: { A: 32, B: 42 } });
    // 12-dot Font A cells: columns * 12 = printable dots; Font B 9-dot cells
    for (const id of ["thermal-58", "thermal-80"] as const) {
      const p = PAPER_PROFILES[id];
      expect(p.columns!.A * 12).toBe(p.printableDots);
      expect(Math.floor(p.printableDots! / 9)).toBeGreaterThanOrEqual(p.columns!.B);
    }
    expect(PDF_PAGE_SPECS.THERMAL_80.widthPt).toBe(226.77);
    expect(Math.abs(PDF_PAGE_SPECS.THERMAL_58.widthPt - mmToPt(58))).toBeLessThan(0.01);
    expect(PDF_PAGE_SPECS.THERMAL_58.widthPt - 2 * PDF_PAGE_SPECS.THERMAL_58.marginPt).toBeCloseTo(mmToPt(48), 1);
    expect(() => paperProfile("thermal-100")).toThrow(RangeError);
  });
  it("counts printer cells: accents and combining marks take one or none, wide characters two", () => {
    expect(columnsOf("é")).toBe(1);
    expect(columnsOf("e\u0301")).toBe(1);
    expect(columnsOf("سلام\u064E")).toBe(4); // a harakat takes no cell
    expect(columnsOf("日本")).toBe(4);
    expect(fitsColumns("Reçu de paiement", 32)).toBe(true);
  });
  it("wraps without splitting 12 345,00 or a letter from its accent", () => {
    const lines = wrapColumns("Total à régler 12\u202F345,00 €", 16);
    expect(lines.join(" ")).toContain("12\u202F345,00");
    expect(wrapColumns("a".repeat(40), 32).map(columnsOf)).toEqual([32, 8]);
  });
  it("two-column rows: label wraps left of the amount, never truncated, RTL mirrors", () => {
    const row = twoColumnLines("Consultation", "350.00", 32);
    expect(row).toHaveLength(1);
    expect(row[0]!.startsWith("Consultation") && row[0]!.endsWith("350.00") && columnsOf(row[0]!) === 32).toBe(true);
    expect(twoColumnLines("الإجمالي", "350.00", 32, { direction: "rtl" })[0]!.startsWith("350.00")).toBe(true);
    expect(twoColumnLines("x", "1".repeat(30), 32)).toHaveLength(2);
    expect(expansionBudget(20, 32)).toBe(27);
  });
});

describe("label sizes", () => {
  it("sizes convert to points with a 2 mm margin", () => {
    for (const [id, l] of Object.entries(LABEL_SIZES)) {
      const spec = labelPageSpec(id as keyof typeof LABEL_SIZES);
      expect(spec.widthPt).toBe(mmToPt(l.widthMm));
      expect(spec.heightPt).toBe(mmToPt(l.heightMm));
      expect(spec.marginPt).toBe(mmToPt(2));
    }
    expect(mmToPt(25.4)).toBe(72);
  });
  it("printer profile registry keeps the two Clinic 80 mm models and falls back to the first", () => {
    expect(Object.keys(THERMAL_PRINTER_PROFILES)).toEqual(["epson-tm-t20iii", "star-tsp143iii"]);
    expect(resolveThermalProfile("star-tsp143iii").nameEn).toBe("Star TSP143III");
    expect(resolveThermalProfile("nope").id).toBe("epson-tm-t20iii");
    expect(resolveThermalProfile(null).paperWidthMm).toBe(80);
  });
});

describe("fixed-width receipt text parity with the Pharmacy receipt-layout", () => {
  const doc = vectors.doc as ReceiptDoc;
  const docAr = vectors.docAr as ReceiptDoc;
  it("English 58 and 80 mm: identical lines and hash (with the Pharmacy total wording)", () => {
    expect(layoutReceiptText(doc, "thermal-58", { totalLabel: "TOTAL" })).toEqual(vectors.en58);
    expect(layoutReceiptText(doc, "thermal-80", { totalLabel: "TOTAL" })).toEqual(vectors.en80);
    expect(contentHash(layoutReceiptText(doc, "thermal-80", { totalLabel: "TOTAL" }))).toBe(vectors.hash);
  });
  it("Arabic RTL 58 and 80 mm: identical lines", () => {
    expect(layoutReceiptText(docAr, "thermal-58", { direction: "rtl", totalLabel: "TOTAL" })).toEqual(vectors.ar58);
    expect(layoutReceiptText(docAr, "thermal-80", { direction: "rtl", totalLabel: "TOTAL" })).toEqual(vectors.ar80);
  });
  it("every line fits its paper, a reprint is byte-identical, the total label follows the locale", () => {
    for (const paper of ["thermal-58", "thermal-80"] as const) {
      const cols = PAPER_PROFILES[paper].columns!.A;
      for (const locale of ["ar", "en", "fr", "es"] as const) {
        const lines = layoutReceiptText(locale === "ar" ? docAr : doc, paper, { locale });
        expect(lines.every((l) => columnsOf(l) <= cols)).toBe(true);
        expect(contentHash(lines)).toBe(contentHash(layoutReceiptText(locale === "ar" ? docAr : doc, paper, { locale })));
      }
    }
    expect(layoutReceiptText(doc, "thermal-58", { locale: "fr" }).some((l) => l.startsWith("Total"))).toBe(true);
    expect(layoutReceiptText(docAr, "thermal-58", { locale: "ar" }).some((l) => l.includes("الإجمالي"))).toBe(true);
  });
  it("toVisualLines shapes Arabic and leaves Latin lines alone", () => {
    const [latin, arabic] = toVisualLines(["Total 350.00", "الإجمالي"], "rtl");
    expect(latin).toBe("Total 350.00");
    expect(arabic).not.toBe("الإجمالي");
    expect(/[\uFE70-\uFEFF]/.test(arabic!)).toBe(true);
  });
});

describe("locale, numerals and deterministic dates", () => {
  it("normalises tags and defaults unknown locales to Arabic (existing behaviour)", () => {
    expect(["ar-EG", "EN-gb", "fr_FR", "es", "de", "", null, undefined].map((x) => normalizeLocale(x as string))).toEqual(["ar", "en", "fr", "es", "ar", "ar", "ar", "ar"]);
    expect(normalizeLocale("de", "en")).toBe("en");
    expect(directionOf("ar")).toBe("rtl");
    expect((["en", "fr", "es"] as const).map(directionOf)).toEqual(["ltr", "ltr", "ltr"]);
  });
  it("digit conversion both ways", () => {
    expect(localizeDigits("R-2026-0042 #17", "arab")).toBe("R-٢٠٢٦-٠٠٤٢ #١٧");
    expect(localizeDigits("٠١٢٣٤٥٦٧٨٩ ۰۱۲۳", "latn")).toBe("0123456789 0123");
  });
  it("decimal strings per locale, no floating point", () => {
    expect(formatDecimalString("1234567.5", "en")).toBe("1,234,567.5");
    expect(formatDecimalString("1234567.5", "fr")).toBe("1\u202F234\u202F567,5");
    expect(formatDecimalString("1234567.5", "es")).toBe("1.234.567,5");
    expect(formatDecimalString("1234.5", "es")).toBe("1234,5"); // four digits are not grouped in Spanish
    expect(formatDecimalString("-350", "ar", { minFraction: 2 })).toBe("-350.00");
    expect(formatDecimalString("1234.50", "ar", { numerals: "arab" })).toBe("١٬٢٣٤٫٥٠");
    expect(formatDecimalString("0.1", "en")).toBe("0.1");
    expect(formatDecimalString("12abc", "en")).toBeNull();
    expect(formatDecimalString("1e5", "en")).toBeNull();
    expect(formatDecimalString("9007199254740993123", "en")).toBe("9,007,199,254,740,993,123"); // beyond Number precision
  });
  it("dates come from the issue instant and a fixed offset, never the device clock or zone", () => {
    expect(formatDateTime("2026-12-25T10:30:00Z")).toBe("25/12/2026 10:30");
    expect(formatDateTime("2026-12-25T23:30:00Z", { offsetMinutes: 120 })).toBe("26/12/2026 01:30");
    expect(formatDateTime("2026-12-25T10:30:00Z", { numerals: "arab" })).toBe("٢٥/١٢/٢٠٢٦ ١٠:٣٠");
    expect(formatDateTime("yesterday")).toBeNull();
    expect(formatDateTime("2026-13-45T99:99:00Z")).toBeNull();
  });
});
