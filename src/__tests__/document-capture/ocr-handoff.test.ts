import { CAPTURE_MODES, MODE_POLICIES, type CaptureMode } from "../../../packages/document-capture/src";
import {
  DEFAULT_ENGINE_MIME_TYPES, MACHINE_DRAFT_OCR_LOCALES, OCR_ELIGIBLE_MODES, OCR_HANDOFF_VERSION, OCR_LANGUAGES, OCR_STRINGS, OCR_STRING_KEYS, buildOcrHandoff,
} from "../../../packages/document-capture/src/ocr-handoff";

const jpg = { mime: "image/jpeg" as const };
const pdf = { mime: "application/pdf" as const };
const heic = { mime: "image/heic" as const };

describe("OCR readiness hand-off (DC-12): type only, no OCR inside the SDK", () => {
  it("eligible modes are exactly the paper-document modes; every original, DICOM, calibrated and generic mode is refused", () => {
    const documentModes = CAPTURE_MODES.filter((m) => MODE_POLICIES[m].transformsAllowed && !MODE_POLICIES[m].captureDelegatedToOwner);
    expect([...OCR_ELIGIBLE_MODES].sort()).toEqual([...documentModes].sort());
    for (const m of CAPTURE_MODES) {
      const h = buildOcrHandoff({ mode: m, pages: [jpg] });
      if (OCR_ELIGIBLE_MODES.includes(m)) expect(h.decision).toBe("ELIGIBLE");
      else { expect(h.decision).toBe("NOT_ELIGIBLE"); expect(h.reasons).toContain("MODE_NOT_OCR_ELIGIBLE"); expect(h.pages).toEqual([]); }
    }
    for (const m of ["CLINICAL_ORIGINAL", "AESTHETICS_ORIGINAL", "CALIBRATED_3D_CAPTURE", "DICOM_ORIGINAL", "GENERIC_FILE_IMPORT"] as CaptureMode[]) expect(OCR_ELIGIBLE_MODES).not.toContain(m);
  });

  it("states what it is not: extraction only, no verification of authenticity, identity, credential status or approval; the SDK reads nothing", () => {
    const h = buildOcrHandoff({ mode: "ID_DOCUMENT", pages: [jpg] });
    expect(h.version).toBe(OCR_HANDOFF_VERSION);
    expect(h.scope).toBe("EXTRACTION_ONLY");
    expect(h.notAssessed).toEqual(["AUTHENTICITY", "IDENTITY", "CREDENTIAL_STATUS", "APPROVAL"]);
    expect(h.ocrPerformedBySdk).toBe(false);
    expect(h.extractionRunsOn).toBe("SERVER");
    expect(h.bytesIncluded).toBe(false);
  });

  it("kill switch: default ON; an explicit false turns the hand-off off without touching capture", () => {
    expect(buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [jpg] }).decision).toBe("ELIGIBLE");
    const off = buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [jpg], enabled: false });
    expect(off.decision).toBe("NOT_ELIGIBLE"); expect(off.reasons).toEqual(["KILL_SWITCH_OFF"]);
  });

  it("no pages, or no page the engine can read, is not eligible and says why; HEIC is not readable by default", () => {
    expect(buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [] }).reasons).toEqual(["NO_PAGES"]);
    const h = buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [heic] });
    expect(h.decision).toBe("NOT_ELIGIBLE"); expect(h.reasons).toEqual(["NO_READABLE_PAGE"]);
    expect(h.pages[0]).toMatchObject({ index: 0, mime: "image/heic", readiness: "TYPE_NOT_READABLE" });
    expect(h.hints).toContain("ocr.replaceUnreadableType");
    expect(DEFAULT_ENGINE_MIME_TYPES).not.toContain("image/heic");
  });

  it("the caller passes the real engine's MIME list; a PDF is readable only when the engine says so", () => {
    expect(buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [pdf] }).decision).toBe("NOT_ELIGIBLE");
    const h = buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [pdf, heic], engineMimeTypes: ["image/jpeg", "application/pdf"] });
    expect(h.decision).toBe("ELIGIBLE"); expect(h.readablePageIndexes).toEqual([0]);
    expect(h.pages.map((p) => p.readiness)).toEqual(["READY", "TYPE_NOT_READABLE"]);
  });

  it("page readiness follows the local quality hint but never blocks: a poor page is still handed over with a retake suggestion", () => {
    const h = buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [{ ...jpg, quality: "ACCEPTABLE" }, { ...jpg, quality: "WARNING" }, { ...jpg, quality: "UNACCEPTABLE" }, { ...jpg, quality: "UNSUPPORTED" }, jpg] });
    expect(h.pages.map((p) => p.readiness)).toEqual(["READY", "READY_CHECK_QUALITY", "RETAKE_SUGGESTED", "READY", "READY"]);
    expect(h.decision).toBe("ELIGIBLE"); expect(h.readablePageIndexes).toEqual([0, 1, 2, 3, 4]);
    expect(h.hints).toContain("ocr.retakeImproves");
  });

  it("languages are hints from the closed set ar, en, fr, es: unknown values are dropped, duplicates removed, default is all four; detection stays in the engine", () => {
    expect(OCR_LANGUAGES).toEqual(["ar", "en", "fr", "es"]);
    expect(buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [jpg] }).languages).toEqual(["ar", "en", "fr", "es"]);
    expect(buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [jpg], languageHints: ["fr", "xx", "fr", "ar"] }).languages).toEqual(["fr", "ar"]);
    expect(buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: [jpg], languageHints: ["de", ""] }).languages).toEqual(["ar", "en", "fr", "es"]);
  });

  it("output carries only allowlisted fields: file names, paths, uris, text and unknown input fields never ride along", () => {
    const dirty = { mime: "image/jpeg", quality: "ACCEPTABLE", name: "ahmed-id.jpg", uri: "file:///secret/a.jpg", ocrText: "NAME: SECRET", file: { uri: "x" } } as unknown as { mime: "image/jpeg" };
    const h = buildOcrHandoff({ mode: "ID_DOCUMENT", pages: [dirty], extra: "x" } as never);
    const json = JSON.stringify(h);
    for (const bad of ["ahmed", "secret", "file:", "SECRET", "uri", "name", "ocrText"]) expect(json).not.toContain(bad);
    expect(Object.keys(h).sort()).toEqual(["bytesIncluded", "decision", "extractionRunsOn", "hints", "languages", "notAssessed", "ocrPerformedBySdk", "pages", "readablePageIndexes", "reasons", "scope", "version"]);
    expect(Object.keys(h.pages[0]!).sort()).toEqual(["index", "mime", "readiness"]);
  });

  it("the page count is bounded so a hostile caller cannot build an unbounded record", () => {
    const many = Array.from({ length: 500 }, () => jpg);
    const h = buildOcrHandoff({ mode: "DOCUMENT_SCAN", pages: many });
    expect(h.pages.length).toBeLessThanOrEqual(100);
    expect(h.reasons).toContain("PAGE_LIMIT_EXCEEDED");
    expect(h.decision).toBe("NOT_ELIGIBLE");
  });

  it("is pure: same input, same output, input untouched", () => {
    const input = { mode: "FINANCIAL_DOCUMENT" as const, pages: [{ ...jpg, quality: "WARNING" as const }], languageHints: ["ar", "en"] };
    const copy = JSON.parse(JSON.stringify(input));
    expect(buildOcrHandoff(input)).toEqual(buildOcrHandoff(input));
    expect(input).toEqual(copy);
  });
});

describe("OCR hand-off strings (ar, en, fr, es)", () => {
  it("every key exists in all four locales, fr and es are marked machine draft, and wording never claims authenticity or validity", () => {
    for (const l of ["ar", "en", "fr", "es"] as const) for (const k of OCR_STRING_KEYS) expect(OCR_STRINGS[l][k]).toEqual(expect.any(String));
    expect(MACHINE_DRAFT_OCR_LOCALES).toEqual(["fr", "es"]);
    const banned = /\b(authentic|genuine|valid|verified|certified|real)\b|أصلي|صحيح|موثق|معتمد|authentique|vérifié|certifié|véritable|auténtic|verificad|certificad/i;
    for (const l of ["ar", "en", "fr", "es"] as const) for (const k of OCR_STRING_KEYS) {
      // the explicit "is not verification" sentence is the one place that names these words, as a negation
      if (k === "ocr.notVerification") continue;
      expect(OCR_STRINGS[l][k]).not.toMatch(banned);
    }
    expect(OCR_STRINGS.en["ocr.notVerification"]).toMatch(/not/i);
  });
  it("Arabic strings contain Arabic letters and no leading or trailing Latin token or digit (bidi-safe)", () => {
    for (const k of OCR_STRING_KEYS) { const s = OCR_STRINGS.ar[k]; expect(s).toMatch(/[\u0600-\u06ff]/); expect(s).not.toMatch(/^[A-Za-z0-9]|[A-Za-z0-9]$/); }
  });
});
