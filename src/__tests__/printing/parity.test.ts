import fixtures from "./parity-fixtures.json";
import {
  createDefaultTemplates, createPdfRenderer, measureLatinText, shapeArabic, toVisualOrder, type PdfRow, type PdfSection, type PrintLocale, type RenderContext,
} from "../../../packages/printing/src";
import { fullPorts, fullRenderer, sha256Node } from "./helpers";

// Byte-for-byte parity with the Clinic builders. The reference hashes were produced by running the Clinic bilingual-pdf.ts, pdf-latin.ts and thermal-templates.ts
// (see parity-fixtures.json "note"). If a hash here changes, the consolidated package no longer renders what the product copies render.
describe("PDF builder parity with the Clinic copy", () => {
  for (const f of fixtures.fixtures) {
    it(`${f.name}: same length and sha256`, () => {
      const input = f.input as { sections: PdfSection[]; format: "A4" | "THERMAL_80" };
      const pdf = fullRenderer().build(input.sections, { format: input.format });
      expect(pdf.length).toBe(f.length);
      expect(sha256Node(pdf)).toBe(f.sha256);
    });
  }

  it("shaping, bidi order and Latin widths match the Clinic functions", () => {
    expect(fixtures.helpers.shape.map(shapeArabic)).toEqual(fixtures.helperOut.shape);
    expect((fixtures.helpers.visual as [string, "ltr" | "rtl"][]).map(([t, d]) => toVisualOrder(t, d))).toEqual(fixtures.helperOut.visual);
    expect((fixtures.helpers.measure as [string, number, boolean][]).map(([t, s, b]) => measureLatinText(t, s, b))).toEqual(fixtures.helperOut.measure);
  });
});

describe("thermal templates parity with the Clinic thermal-templates (fixed issue time)", () => {
  const templates = createDefaultTemplates();
  const ctx = (locale: PrintLocale): RenderContext => ({
    locale, paper: "thermal-80", issuedAt: "2026-12-25T10:30:00Z", offsetMinutes: 0, numerals: "latn", reprint: false, attempt: 1, pdf: createPdfRenderer(fullPorts()),
  });
  for (const t of fixtures.templates) {
    it(`${t.template} ${t.locale}: same bytes`, () => {
      const tpl = templates.get(t.template);
      const doc = tpl.render(tpl.validate(t.data), ctx(t.locale as PrintLocale));
      if (doc.kind !== "pdf") throw new Error("expected pdf");
      expect(doc.bytes.length).toBe(t.length);
      expect(sha256Node(doc.bytes)).toBe(t.sha256);
      expect(doc.pages).toBe(1);
    });
  }
});

describe("one deliberate divergence: Arabic-Indic digits keep their order", () => {
  it("a run of Arabic-Indic digits is not reversed inside RTL text", () => {
    const v = toVisualOrder("المجموع ١٢٣", "rtl");
    expect(v.startsWith("١٢٣")).toBe(true); // digits at the visual left of an RTL line, in reading order
  });
});
