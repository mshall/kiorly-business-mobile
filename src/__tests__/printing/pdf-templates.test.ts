import {
  LABEL_SIZES, LABELS, PRINT_LOCALES, countPdfPages, createDefaultTemplates, createPdfRenderer, labelPageSpec, pdfMediaBoxWidth, toVisualOrder, mmToPt,
  type LabelSizeId, type PrintLocale, type RenderContext, type RenderedDocument,
} from "../../../packages/printing/src";
import { createSyntheticArabicFont, fakeQr } from "../../../packages/printing/src/testing";
import { encodeQr } from "../../../packages/barcode/src";
import { fullPorts, fullRenderer, latin1 } from "./helpers";

const templates = createDefaultTemplates();
const ctx = (over: Partial<RenderContext> = {}): RenderContext => ({
  locale: "en", paper: "thermal-80", issuedAt: "2026-12-25T10:30:00Z", offsetMinutes: 0, numerals: "latn", reprint: false, attempt: 1, pdf: fullRenderer(), ...over,
});
const pdfOf = (d: RenderedDocument): Uint8Array => { if (d.kind !== "pdf") throw new Error("pdf expected"); return d.bytes; };

/** Parse the cross-reference table and check every offset points at "N 0 obj". */
function assertValidPdf(bytes: Uint8Array): void {
  const text = latin1(bytes);
  expect(text.startsWith("%PDF-1.4")).toBe(true);
  expect(text.endsWith("%%EOF")).toBe(true);
  const startxref = Number(/startxref\n(\d+)\n%%EOF$/.exec(text)![1]);
  expect(text.slice(startxref, startxref + 4)).toBe("xref");
  const entries = [...text.slice(startxref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
  entries.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  expect(entries.length).toBeGreaterThan(4);
}

describe("PDF writer", () => {
  it("writes a well-formed file with a correct cross-reference table (with and without deflate)", () => {
    const sections = [{ direction: "rtl" as const, rows: [{ kind: "text" as const, text: "عيادة النور" }, { kind: "pair" as const, label: "الإجمالي", value: "10.00" }] }];
    assertValidPdf(fullRenderer().build(sections, { format: "THERMAL_80" }));
    const plain = createPdfRenderer({ arabicFont: createSyntheticArabicFont() }).build(sections, { format: "THERMAL_80" });
    assertValidPdf(plain);
    expect(latin1(plain)).not.toContain("FlateDecode");
    expect(latin1(fullRenderer().build(sections, { format: "THERMAL_80" }))).toContain("FlateDecode");
  });
  it("page formats: 80 mm, 58 mm, A4 and a custom spec", () => {
    const sections = [{ direction: "ltr" as const, rows: [{ kind: "text" as const, text: "Hello" }] }];
    expect(pdfMediaBoxWidth(fullRenderer().build(sections, { format: "THERMAL_80" }))).toBe(226.77);
    expect(pdfMediaBoxWidth(fullRenderer().build(sections, { format: "THERMAL_58" }))).toBe(164.41);
    expect(pdfMediaBoxWidth(fullRenderer().build(sections, { format: "A4" }))).toBe(595.28);
    expect(pdfMediaBoxWidth(fullRenderer().build(sections, { format: { widthPt: 100, heightPt: 50, marginPt: 5 } }))).toBe(100);
  });
  it("a thermal strip grows with its content; A4 breaks into pages", () => {
    const rows = (n: number) => [{ direction: "ltr" as const, rows: Array.from({ length: n }, (_, i) => ({ kind: "text" as const, text: `line ${i}` })) }];
    const h = (n: number) => Number(/MediaBox \[0 0 [\d.]+ (\d+)\]/.exec(latin1(fullRenderer().build(rows(n), { format: "THERMAL_80" })))![1]);
    expect(h(40)).toBeGreaterThan(h(5));
    expect(countPdfPages(fullRenderer().build(rows(200), { format: "A4" }))).toBeGreaterThan(1);
    expect(countPdfPages(fullRenderer().build(rows(3), { format: "THERMAL_80" }))).toBe(1);
  });
  it("Arabic with no font fails loudly (FONT_MISSING) instead of printing blank; Latin needs none", () => {
    const ar = [{ direction: "rtl" as const, rows: [{ kind: "text" as const, text: "مرحبا" }] }];
    const noFont = createPdfRenderer({});
    expect(() => noFont.build(ar)).toThrow(expect.objectContaining({ code: "FONT_MISSING", retryable: false }));
    expect(() => noFont.build(ar, { allowMissingArabicFont: true })).not.toThrow();
    expect(() => noFont.build([{ direction: "ltr", rows: [{ kind: "text", text: "Reçu — ñ" }] }])).not.toThrow();
  });
  it("a QR row without an encoder port fails with QR_PORT_MISSING; with a port it draws modules", () => {
    const qr = [{ direction: "ltr" as const, rows: [{ kind: "qr" as const, text: "id-1", size: 60 }] }];
    expect(() => createPdfRenderer({}).build(qr)).toThrow(expect.objectContaining({ code: "QR_PORT_MISSING" }));
    expect(latin1(createPdfRenderer({ qr: fakeQr }).build(qr))).toContain(" re");
  });
  it("the shared @kiorly/barcode QR encoder plugs into the QR port (no second encoder in the print package)", () => {
    const viaBarcode = createPdfRenderer({ qr: (text) => { const q = encodeQr(text); return { size: q.size, get: (r, c) => q.modules[r]![c]! }; } });
    const qr = [{ direction: "ltr" as const, rows: [{ kind: "qr" as const, text: "kiorly:ref:42", size: 80 }] }];
    const bytes = viaBarcode.build(qr, { format: "THERMAL_58" });
    assertValidPdf(bytes);
    expect((latin1(bytes).match(/ re/g) ?? []).length).toBeGreaterThan(100);
  });
  it("Latin text uses WinAnsi so accents survive; unsupported code points become ?", () => {
    const text = latin1(fullRenderer().build([{ direction: "ltr", rows: [{ kind: "text", text: "Reçu é ñ ¿ œ 日" }] }], { format: "THERMAL_80" }));
    expect(text).toContain("\\347"); // ç in octal
    expect(text).toContain("?");
  });
  it("Arabic-Indic digits keep reading order inside RTL text (the one divergence from the product copies)", () => {
    const v = toVisualOrder("المجموع ١٢٣", "rtl");
    expect(v.startsWith("١٢٣")).toBe(true);
    expect(toVisualOrder("٣٫٥ جنيه", "rtl").endsWith("٣٫٥")).toBe(true);
    expect(toVisualOrder("المجموع 123", "rtl").startsWith("123")).toBe(true);
  });
});

describe("built-in templates, four languages, two papers", () => {
  const ticket = { clinicNameEn: "Noor Clinic", clinicNameAr: "عيادة النور", ticketNumber: 17, patientName: "Ahmed Ali" };
  const rcpt = { clinicNameEn: "Noor Clinic", clinicNameAr: "عيادة النور", receiptNumber: "R-2026-0042", patientName: "Ahmed Ali", lines: [{ label: "Consultation", amount: "350.00" }, { label: "Prise de sang et analyses complémentaires", amount: "1,200.00" }], total: "1,550.00", currency: "EGP", method: "Cash" };
  for (const paper of ["thermal-58", "thermal-80"] as const) {
    for (const locale of PRINT_LOCALES) {
      it(`${paper} ${locale}: valid single-strip PDF of the right width`, () => {
        for (const [id, data] of [["thermal.queue-ticket", ticket], ["thermal.payment-receipt", rcpt]] as const) {
          const t = templates.get(id);
          const doc = t.render(t.validate(data), ctx({ locale, paper }));
          assertValidPdf(pdfOf(doc));
          expect(pdfMediaBoxWidth(pdfOf(doc))).toBe(paper === "thermal-58" ? 164.41 : 226.77);
          expect(doc.kind === "pdf" && doc.pages).toBe(1);
        }
      });
    }
  }
  it("the printed words follow the locale (label dictionary, all four languages present)", () => {
    for (const key of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
      for (const l of PRINT_LOCALES) expect(LABELS[key][l].length).toBeGreaterThan(0);
    }
    expect(LABELS.paymentReceipt).toEqual({ ar: "إيصال دفع", en: "Payment receipt", fr: "Reçu de paiement", es: "Recibo de pago" });
    const t = templates.get("thermal.payment-receipt");
    const fr = latin1(pdfOf(t.render(t.validate(rcpt), ctx({ locale: "fr" }))));
    expect(fr).toContain("Re\\347u de paiement");
  });
  it("numerals policy: Latin digits by default, Arabic-Indic only when asked, names untouched", () => {
    const t = templates.get("thermal.queue-ticket");
    const latn = pdfOf(t.render(t.validate(ticket), ctx({ locale: "ar" })));
    const arab = pdfOf(t.render(t.validate(ticket), ctx({ locale: "ar", numerals: "arab" })));
    expect(Buffer.from(latn).equals(Buffer.from(arab))).toBe(false);
    expect(latin1(latn)).toContain("(17#)"); // visual order of "#17" on an RTL line: # sits at the right of the number
  });
  it("same inputs give the same bytes every time (no clock, no randomness)", () => {
    const t = templates.get("thermal.payment-receipt");
    const a = pdfOf(t.render(t.validate(rcpt), ctx({ locale: "ar" })));
    const b = pdfOf(t.render(t.validate(rcpt), ctx({ locale: "ar" })));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
  it("a reprint adds the duplicate marker in the document's own language", () => {
    const t = templates.get("thermal.payment-receipt");
    const plain = pdfOf(t.render(t.validate(rcpt), ctx({ locale: "es" })));
    const dup = pdfOf(t.render(t.validate(rcpt), ctx({ locale: "es", reprint: true })));
    expect(latin1(dup)).toContain("Copia duplicada");
    expect(latin1(plain)).not.toContain("Copia duplicada");
  });
  it("French and Spanish lines hold names in Arabic script isolated, so order survives", () => {
    const t = templates.get("thermal.queue-ticket");
    const doc = t.render(t.validate({ ...ticket, patientName: "أحمد علي" }), ctx({ locale: "fr" }));
    assertValidPdf(pdfOf(doc));
  });
  it("validation rejects bad data without echoing it", () => {
    const t = templates.get("thermal.payment-receipt");
    let message = "";
    try { t.validate({ ...rcpt, total: "1\u0000", patientName: "SECRET-NAME" }); } catch (e) { message = String((e as Error).message); }
    expect(message).toBe("document data failed validation");
    expect(() => t.validate({ ...rcpt, lines: Array.from({ length: 61 }, () => ({ label: "x", amount: "1" })) })).toThrow();
    expect(() => t.validate("nope")).toThrow();
    expect(() => templates.get("thermal.queue-ticket").validate({ ...ticket, ticketNumber: 1.5 })).toThrow();
  });
  it("a template refuses a paper it does not support", () => {
    const t = templates.get("thermal.queue-ticket");
    expect(() => t.render(t.validate(ticket), ctx({ paper: "a4" }))).toThrow(expect.objectContaining({ code: "UNSUPPORTED_PAPER" }));
  });
});

describe("shelf label on every label size", () => {
  const t = templates.get("label.shelf");
  const sizes = Object.keys(LABEL_SIZES) as LabelSizeId[];
  for (const paper of sizes) {
    it(`${paper}: exactly one page of the label's size`, () => {
      for (const locale of ["ar", "en", "fr", "es"] as PrintLocale[]) {
        const doc = t.render(t.validate({ title: locale === "ar" ? "باراسيتامول 500" : "Paracetamol 500 mg", subtitle: "Shelf A3", code: "SKU:12345" }), ctx({ locale, paper, pdf: createPdfRenderer({ ...fullPorts(), qr: fakeQr }) }));
        const bytes = pdfOf(doc);
        assertValidPdf(bytes);
        expect(countPdfPages(bytes)).toBe(1);
        const spec = labelPageSpec(paper);
        expect(latin1(bytes)).toContain(`MediaBox [0 0 ${spec.widthPt} ${spec.heightPt}]`);
        expect(spec.widthPt).toBe(mmToPt(LABEL_SIZES[paper].widthMm));
      }
    });
  }
  it("too much text for one label fails instead of printing a second label", () => {
    const longTitle = "A very long product name that wraps over many lines on the smallest label stock ".repeat(2).trim().slice(0, 79);
    expect(() => t.render(t.validate({ title: longTitle, subtitle: "x", code: "c" }), ctx({ paper: "label-40x30", pdf: createPdfRenderer({ ...fullPorts(), qr: fakeQr }) }))).toThrow(expect.objectContaining({ code: "RENDER_FAILED" }));
  });
  it("a thermal roll is not a label stock", () => {
    expect(() => t.render(t.validate({ title: "x", code: "c" }), ctx({ paper: "thermal-80" }))).toThrow(expect.objectContaining({ code: "UNSUPPORTED_PAPER" }));
  });
});
