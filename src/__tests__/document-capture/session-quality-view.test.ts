import { CAPTURE_LOCALES, CAPTURE_MODES, CAPTURE_STRINGS, QUALITY_STATES, type CaptureMode, type CapturedPage, type TempFileRef } from "../../../packages/document-capture/src";
import { HINT_STRINGS, PAGE_COUNT_STRINGS } from "../../../packages/document-capture/src/session/hint-strings";
import { QUALITY_HINT_CODES, assessPageQuality, hintStringKey, type QualityThresholds } from "../../../packages/document-capture/src/session/quality-model";
import { initialSession, reduceSession } from "../../../packages/document-capture/src/session/session";
import { MIN_TOUCH_TARGET_PT, buildReviewViewModel, format } from "../../../packages/document-capture/src/session/view-model";
import { ALLOWED_MIME_BY_MODE, acceptForMode, normaliseMime } from "../../../packages/document-capture/src/runtime/mime";

const T: QualityThresholds = {
  BLUR: { warn: 0.5, fail: 0.3, direction: "LOWER_IS_WORSE" }, GLARE: { warn: 0.05, fail: 0.15, direction: "HIGHER_IS_WORSE" }, LOW_LIGHT: { warn: 90, fail: 50, direction: "LOWER_IS_WORSE" },
  LOW_RESOLUTION: { warn: 1200, fail: 800, direction: "LOWER_IS_WORSE" }, CROPPED_EDGES: { warn: 0.97, fail: 0.9, direction: "LOWER_IS_WORSE" }, SKEW: { warn: 8, fail: 20, direction: "HIGHER_IS_WORSE" }, BLANK_PAGE: { warn: 0.01, fail: 0.002, direction: "LOWER_IS_WORSE" },
};
const base = { pageId: "p", mode: "DOCUMENT_SCAN" as CaptureMode, mime: "image/jpeg" as const, byteSize: 1000 };
const stateOf = (a: ReturnType<typeof assessPageQuality>, id: string) => a.checks.find((c) => c.id === id)?.state;

describe("quality-validation result model", () => {
  it("without measurements or thresholds no image check is claimed: each one is UNSUPPORTED, never ACCEPTABLE", () => {
    const a = assessPageQuality({ ...base, byteSize: 0 });
    expect(a.checks.filter((c) => c.id !== "MIME_NOT_ALLOWED").every((c) => c.state === "UNSUPPORTED")).toBe(true);
    expect(a.scope).toBe("LOCAL_HINT_ONLY");
    expect(QUALITY_STATES).toContain(a.state);
  });
  it("measured values map to ACCEPTABLE, WARNING and UNACCEPTABLE with the right direction", () => {
    const ok = assessPageQuality({ ...base, measurements: { blurScore: 0.9, glareRatio: 0.0, meanLuma: 140, shortSidePx: 2000, edgeClearance: 1, skewDegrees: -2, inkRatio: 0.1 }, thresholds: T });
    expect(ok.state).toBe("ACCEPTABLE"); expect(ok.hints).toEqual([]);
    const warn = assessPageQuality({ ...base, measurements: { blurScore: 0.4 }, thresholds: T });
    expect(stateOf(warn, "BLUR")).toBe("WARNING"); expect(warn.state).toBe("WARNING");
    const fail = assessPageQuality({ ...base, measurements: { blurScore: 0.2, glareRatio: 0.2, skewDegrees: -25 }, thresholds: T });
    expect(fail.state).toBe("UNACCEPTABLE");
    expect(stateOf(fail, "GLARE")).toBe("UNACCEPTABLE"); expect(stateOf(fail, "SKEW")).toBe("UNACCEPTABLE"); // skew sign ignored
    expect(fail.hints.slice(0, 3).sort()).toEqual(["ALIGN_STRAIGHT", "REDUCE_GLARE", "STEADY_CAMERA"]);
  });
  it("a measurement without a threshold (or a threshold without a measurement) is not measured", () => {
    expect(stateOf(assessPageQuality({ ...base, measurements: { blurScore: 0.01 } }), "BLUR")).toBe("UNSUPPORTED");
    expect(stateOf(assessPageQuality({ ...base, thresholds: T }), "BLUR")).toBe("UNSUPPORTED");
    expect(stateOf(assessPageQuality({ ...base, measurements: { blurScore: Number.NaN }, thresholds: T }), "BLUR")).toBe("UNSUPPORTED");
  });
  it("file size: over the limit is UNACCEPTABLE, near it a WARNING, no limit means not measured", () => {
    const lim = { maxBytes: 1000 };
    expect(stateOf(assessPageQuality({ ...base, byteSize: 1001, limits: lim }), "FILE_TOO_LARGE")).toBe("UNACCEPTABLE");
    expect(stateOf(assessPageQuality({ ...base, byteSize: 900, limits: lim }), "FILE_TOO_LARGE")).toBe("WARNING");
    expect(stateOf(assessPageQuality({ ...base, byteSize: 500, limits: lim }), "FILE_TOO_LARGE")).toBe("ACCEPTABLE");
    expect(stateOf(assessPageQuality({ ...base }), "FILE_TOO_LARGE")).toBe("UNSUPPORTED");
  });
  it("file type follows the mode: a PDF is fine for a document, refused for a clinical original", () => {
    expect(stateOf(assessPageQuality({ ...base, mime: "application/pdf" }), "MIME_NOT_ALLOWED")).toBe("ACCEPTABLE");
    const clinicalPdf = assessPageQuality({ ...base, mode: "CLINICAL_ORIGINAL", mime: "application/pdf" });
    expect(stateOf(clinicalPdf, "MIME_NOT_ALLOWED")).toBe("UNACCEPTABLE"); expect(clinicalPdf.hints).toContain("USE_SUPPORTED_FILE_TYPE");
  });
  it("for non-document modes an image-quality score can warn but never block; a hard file check still blocks", () => {
    for (const mode of CAPTURE_MODES.filter((m) => !["DOCUMENT_SCAN", "PRESCRIPTION_SCAN", "ID_DOCUMENT", "INSURANCE_DOCUMENT", "FINANCIAL_DOCUMENT", "CONSENT_DOCUMENT", "HISTORICAL_RECORD"].includes(m))) {
      const a = assessPageQuality({ ...base, mode, mime: mode === "DICOM_ORIGINAL" ? "application/dicom" : "image/jpeg", measurements: { blurScore: 0.01, glareRatio: 0.9 }, thresholds: T });
      expect(stateOf(a, "BLUR")).toBe("WARNING");
      expect(a.checks.filter((c) => c.id !== "MIME_NOT_ALLOWED" && c.id !== "FILE_TOO_LARGE").some((c) => c.state === "UNACCEPTABLE")).toBe(false);
    }
  });
  it("hints are ordered most severe first, deduplicated, and QUALITY_NOT_MEASURED appears only when nothing was measured", () => {
    const a = assessPageQuality({ ...base, measurements: { blurScore: 0.4, glareRatio: 0.2 }, thresholds: T });
    expect(a.hints[0]).toBe("REDUCE_GLARE"); expect(new Set(a.hints).size).toBe(a.hints.length);
    // the file type check is deterministic, so a page with no image measurements is not UNSUPPORTED overall: it only says what was measured
    const nothing = assessPageQuality({ ...base, byteSize: 0 });
    expect(nothing.state).toBe("ACCEPTABLE");
    expect(nothing.checks.filter((c) => c.state === "UNSUPPORTED").map((c) => c.id)).toEqual(expect.arrayContaining(["BLUR", "GLARE", "FILE_TOO_LARGE"]));
  });
  it("never presents a result as authenticity or correctness: scope literal, hint text and state labels carry no such claim", () => {
    const banned = /authentic|genuine|forg|valid|verified|certif|clinical|diagnos|\bcorrect\b|auténtic|authentique|valide|válid|conforme|صحيح|أصلي|موثق|معتمد|سليم|مصدق/i;
    for (const l of CAPTURE_LOCALES) {
      for (const k of QUALITY_HINT_CODES) expect(HINT_STRINGS[l][k]).not.toMatch(banned);
      for (const s of QUALITY_STATES) expect(CAPTURE_STRINGS[l][`documentCapture.quality.${s}`]).not.toMatch(banned);
    }
    for (const k of QUALITY_HINT_CODES) expect(k).not.toMatch(/AUTHENTIC|VALID|VERIF|GENUINE|CORRECT/);
  });
});

describe("hint strings, four languages", () => {
  it("every hint code has a non-empty string in ar, en, fr and es, and no extra keys exist", () => {
    for (const l of CAPTURE_LOCALES) {
      expect(Object.keys(HINT_STRINGS[l]).sort()).toEqual([...QUALITY_HINT_CODES].sort());
      for (const k of QUALITY_HINT_CODES) expect(HINT_STRINGS[l][k].trim().length).toBeGreaterThan(3);
      expect(PAGE_COUNT_STRINGS[l]).toContain("{{count}}");
    }
    expect(hintStringKey("REDUCE_GLARE")).toBe("documentCapture.hint.REDUCE_GLARE");
  });
  it("Arabic hints contain Arabic script and the other locales do not", () => {
    for (const k of QUALITY_HINT_CODES) { expect(HINT_STRINGS.ar[k]).toMatch(/[\u0600-\u06FF]/); expect(HINT_STRINGS.en[k]).not.toMatch(/[\u0600-\u06FF]/); }
  });
});

describe("mime helpers", () => {
  it("normalises reported types to the closed set", () => {
    expect(normaliseMime("IMAGE/JPG")).toBe("image/jpeg"); expect(normaliseMime("image/heif")).toBe("image/heic"); expect(normaliseMime("image/png; charset=x")).toBe("image/png");
    expect(normaliseMime("text/html")).toBe("application/octet-stream"); expect(normaliseMime(undefined)).toBe("application/octet-stream");
  });
  it("octet-stream is accepted only by DICOM and generic import; calibrated 3D accepts nothing", () => {
    for (const m of CAPTURE_MODES) expect(ALLOWED_MIME_BY_MODE[m].includes("application/octet-stream")).toBe(m === "DICOM_ORIGINAL" || m === "GENERIC_FILE_IMPORT");
    expect(ALLOWED_MIME_BY_MODE.CALIBRATED_3D_CAPTURE).toEqual([]);
    expect(acceptForMode("DICOM_ORIGINAL")).toBe(".dcm,application/dicom"); expect(acceptForMode("GENERIC_FILE_IMPORT")).toBe("");
    expect(acceptForMode("ID_DOCUMENT")).toContain("application/pdf"); expect(acceptForMode("CLINICAL_ORIGINAL")).not.toContain("pdf");
  });
});

describe("review view model (accessibility rules encoded once)", () => {
  const ref = (h: string): TempFileRef => ({ handle: h, uri: "u", createdAtMs: 0, requestId: "r", state: "CREATED" });
  const cp = (id: string): CapturedPage => ({ pageId: id, file: ref(id), mime: "image/jpeg", byteSize: 1, origin: "NATIVE_SCANNER" });
  const sessionWith = (n: number) => { let s = reduceSession(initialSession({ requestId: "r", mode: "DOCUMENT_SCAN", maxPages: 4 }), { type: "BEGIN_CAPTURE" }).state; s = reduceSession(s, { type: "PAGES_CAPTURED", pages: Array.from({ length: n }, (_, i) => cp(`p${i}`)) }).state; return s; };
  it("RTL only for Arabic; the touch target is 44 pt; each page has an accessible label with position and quality text", () => {
    const s = sessionWith(2);
    const ar = buildReviewViewModel(s, "ar"); const en = buildReviewViewModel(s, "en");
    expect(ar.direction).toBe("rtl"); expect(en.direction).toBe("ltr"); expect(ar.minTouchTargetPt).toBe(MIN_TOUCH_TARGET_PT); expect(MIN_TOUCH_TARGET_PT).toBe(44);
    expect(en.pages[0].accessibleLabel).toBe("Page 1 of 2. Quality could not be checked");
    expect(en.pageCountAnnouncement).toBe("Pages: 2");
    for (const p of ar.pages) { expect(p.accessibleLabel).toMatch(/[\u0600-\u06FF]/); expect(p.accessibleLabel.length).toBeGreaterThan(5); }
  });
  it("quality is always text plus a glyph token, never colour only, including when nothing was measured", () => {
    for (const l of CAPTURE_LOCALES) for (const p of buildReviewViewModel(sessionWith(1), l).pages) { expect(p.qualityLabel.length).toBeGreaterThan(0); expect(p.qualityGlyph).toBe("unknown"); }
  });
  it("controls follow the session: cannot add past the limit, cannot confirm an empty session; edits only shown when an applier exists", () => {
    expect(buildReviewViewModel(sessionWith(4), "en").canAddPage).toBe(false);
    expect(buildReviewViewModel(sessionWith(1), "en").canAddPage).toBe(true);
    const r = reduceSession(sessionWith(1), { type: "ROTATE", pageId: "p0", turns: 1 }).state;
    expect(buildReviewViewModel(r, "en", false).pages[0].rotation).toBe(0);
    expect(buildReviewViewModel(r, "en", true).pages[0].rotation).toBe(90);
  });
  it("formats {{vars}} and leaves unknown ones empty", () => { expect(format("a {{x}} b {{y}}", { x: 3 })).toBe("a 3 b "); });
});
