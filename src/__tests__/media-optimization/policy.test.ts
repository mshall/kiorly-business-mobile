import { MAX_ATTEMPTS, MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS, MEDIA_CLASSES, MEDIA_PROFILES, planOptimization, validateInput } from "../../../packages/media-optimization/src";
import { photo } from "./helpers";

describe("profiles", () => {
  it("numbers are fixed (changing one is a deliberate, versioned act)", () => {
    expect(MEDIA_CLASSES).toEqual(["avatar", "attachment", "preview", "clinical_original"]);
    expect(MEDIA_PROFILES.avatar).toEqual({ maxLongEdgePx: 512, targetBytes: 100_000, startQuality: 0.85, minQuality: 0.6, qualityStep: 0.1, minEdgePx: 256, edgeFactor: 0.8 });
    expect(MEDIA_PROFILES.attachment).toEqual({ maxLongEdgePx: 2048, targetBytes: 1_500_000, startQuality: 0.85, minQuality: 0.6, qualityStep: 0.1, minEdgePx: 1024, edgeFactor: 0.8 });
    expect(MEDIA_PROFILES.preview).toEqual({ maxLongEdgePx: 512, targetBytes: 80_000, startQuality: 0.7, minQuality: 0.5, qualityStep: 0.1, minEdgePx: 256, edgeFactor: 0.8 });
    expect(MEDIA_PROFILES.clinical_original).toBeNull();
    expect([MAX_ATTEMPTS, MAX_SOURCE_BYTES, MAX_SOURCE_PIXELS]).toEqual([12, 64 * 1024 * 1024, 100_000_000]);
  });
});

describe("validateInput", () => {
  it("accepts a normal photo and the listed mimes", () => {
    for (const mime of ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"]) expect(validateInput(photo({ mime }))).toEqual({ ok: true });
  });
  it("other media types are unsupported, never guessed", () => {
    for (const mime of ["image/gif", "image/svg+xml", "application/pdf", "video/mp4", "", "IMAGE/JPEG "]) expect(validateInput(photo({ mime }))).toEqual({ ok: false, status: "unsupported", code: "MIME_NOT_SUPPORTED" });
  });
  it("bad dimensions and sizes are invalid", () => {
    for (const o of [{ width: 0 }, { height: 0 }, { width: -1 }, { width: 1.5 }, { height: Number.NaN }, { width: Infinity }, { bytes: 0 }, { bytes: -5 }, { bytes: 10.5 }, { bytes: Number.NaN }]) expect(validateInput(photo(o as never))).toEqual({ ok: false, status: "invalid", code: "BAD_DIMENSIONS" });
  });
  it("limits are inclusive at the cap and refused above", () => {
    expect(validateInput(photo({ width: 10_000, height: 10_000 }))).toEqual({ ok: true });
    expect(validateInput(photo({ width: 10_000, height: 10_001 }))).toEqual({ ok: false, status: "invalid", code: "TOO_MANY_PIXELS" });
    expect(validateInput(photo({ bytes: MAX_SOURCE_BYTES }))).toEqual({ ok: true });
    expect(validateInput(photo({ bytes: MAX_SOURCE_BYTES + 1 }))).toEqual({ ok: false, status: "invalid", code: "SOURCE_TOO_LARGE" });
  });
  it("metadata state must be a known value", () => { expect(validateInput(photo({ metadata: "gps" as never }))).toEqual({ ok: false, status: "invalid", code: "BAD_METADATA_STATE" }); });
  it("orientation, when present, is 1..8", () => {
    for (const o of [1, 3, 8]) expect(validateInput(photo({ orientation: o as never }))).toEqual({ ok: true });
    for (const o of [0, 9, 2.5]) expect(validateInput(photo({ orientation: o as never }))).toEqual({ ok: false, status: "invalid", code: "BAD_ORIENTATION" });
  });
});

describe("planOptimization", () => {
  it("clinical, unknown and inherited class names are never planned", () => {
    for (const c of ["clinical_original", "wound", "dicom", "", "constructor", "toString", "__proto__"]) expect(planOptimization(photo({ mediaClass: c }))).toEqual({ action: "skip", reason: "CLINICAL_ORIGINAL" });
  });
  it("a large photo plans a transform at the profile edge and quality, jpeg, EXIF stripped and orientation baked in", () => {
    expect(planOptimization(photo())).toEqual({ action: "transform", outputMime: "image/jpeg", longEdgePx: 2048, quality: 0.85, minQuality: 0.6, qualityStep: 0.1, minEdgePx: 1024, edgeFactor: 0.8, targetBytes: 1_500_000, hardCapBytes: 3_000_000 });
  });
  it("never upscales: a small photo keeps its own long edge", () => {
    const p = planOptimization(photo({ width: 800, height: 1200, bytes: 4_000_000 }));
    expect(p).toMatchObject({ action: "transform", longEdgePx: 1200, minEdgePx: 1024 });
    const q = planOptimization(photo({ width: 600, height: 400, bytes: 4_000_000 }));
    expect(q).toMatchObject({ action: "transform", longEdgePx: 600, minEdgePx: 600 });
  });
  it("keeps a clean photo that is already inside the budget", () => {
    expect(planOptimization(photo({ width: 1600, height: 1200, bytes: 900_000, metadata: "none" }))).toEqual({ action: "keep", reason: "ALREADY_WITHIN_BUDGET" });
    expect(planOptimization(photo({ width: 1600, height: 1200, bytes: 1_500_000, metadata: "none" }))).toEqual({ action: "keep", reason: "ALREADY_WITHIN_BUDGET" });
    expect(planOptimization(photo({ width: 1600, height: 1200, bytes: 900_000, metadata: "orientation_only", orientation: 1 }))).toEqual({ action: "keep", reason: "ALREADY_WITHIN_BUDGET" });
    expect(planOptimization(photo({ width: 1600, height: 1200, bytes: 900_000, metadata: "orientation_only" }))).toEqual({ action: "keep", reason: "ALREADY_WITHIN_BUDGET" });
    expect(planOptimization(photo({ width: 2048, height: 1000, bytes: 900_000, metadata: "none" }))).toEqual({ action: "keep", reason: "ALREADY_WITHIN_BUDGET" });
  });
  it("transforms when anything about the file needs fixing", () => {
    const base = { width: 1600, height: 1200, bytes: 900_000, metadata: "none" as const };
    expect(planOptimization(photo({ ...base, bytes: 1_500_001 })).action).toBe("transform");
    expect(planOptimization(photo({ ...base, width: 2049, height: 100 })).action).toBe("transform");
    expect(planOptimization(photo({ ...base, height: 2049, width: 100 })).action).toBe("transform");
    for (const metadata of ["has_location", "has_other", "unknown"] as const) expect(planOptimization(photo({ ...base, metadata })).action).toBe("transform");
    expect(planOptimization(photo({ ...base, metadata: "orientation_only", orientation: 6 })).action).toBe("transform");
    for (const mime of ["image/heic", "image/heif", "image/webp"]) expect(planOptimization(photo({ ...base, mime })).action).toBe("transform");
  });
  it("png with alpha stays png and does not use a quality loop; png without alpha becomes jpeg", () => {
    expect(planOptimization(photo({ mime: "image/png", hasAlpha: true }))).toMatchObject({ outputMime: "image/png", quality: 1, minQuality: 1 });
    expect(planOptimization(photo({ mime: "image/png", hasAlpha: false }))).toMatchObject({ outputMime: "image/jpeg", quality: 0.85 });
    expect(planOptimization(photo({ mime: "image/png" }))).toMatchObject({ outputMime: "image/jpeg" });
    expect(planOptimization(photo({ mime: "image/jpeg", hasAlpha: true }))).toMatchObject({ outputMime: "image/jpeg" });
  });
  it("a clean png with alpha inside the budget is kept", () => { expect(planOptimization(photo({ mime: "image/png", hasAlpha: true, width: 500, height: 500, bytes: 50_000, metadata: "none", mediaClass: "avatar" })).action).toBe("keep"); });
  it("network caps only lower the plan, never raise it", () => {
    expect(planOptimization(photo(), { maxLongEdgePx: 1280, quality: 0.7, targetBytes: 400_000 })).toMatchObject({ longEdgePx: 1280, quality: 0.7, minQuality: 0.6, targetBytes: 400_000, hardCapBytes: 800_000, minEdgePx: 1024 });
    expect(planOptimization(photo(), { maxLongEdgePx: 99_999, quality: 1, targetBytes: 99_999_999 })).toMatchObject({ longEdgePx: 2048, quality: 0.85, targetBytes: 1_500_000 });
    expect(planOptimization(photo(), { quality: 0.4 })).toMatchObject({ quality: 0.4, minQuality: 0.4 });
    expect(planOptimization(photo(), { maxLongEdgePx: 600 })).toMatchObject({ longEdgePx: 600, minEdgePx: 600 });
  });
  it("invalid caps are ignored, not trusted", () => {
    const base = planOptimization(photo());
    for (const caps of [{ maxLongEdgePx: 0 }, { maxLongEdgePx: -1 }, { maxLongEdgePx: Number.NaN }, { maxLongEdgePx: 1.5 }, { quality: 0 }, { quality: -0.2 }, { quality: Number.NaN }, { targetBytes: 0 }, { targetBytes: -9 }, { targetBytes: Number.NaN }, { targetBytes: Infinity }]) expect(planOptimization(photo(), caps)).toEqual(base);
  });
  it("a cap above 1 for quality is treated as 1 (no effect)", () => { expect(planOptimization(photo(), { quality: 5 })).toEqual(planOptimization(photo())); });
  it("avatar and preview use their own profiles", () => {
    expect(planOptimization(photo({ mediaClass: "avatar" }))).toMatchObject({ longEdgePx: 512, targetBytes: 100_000, minEdgePx: 256 });
    expect(planOptimization(photo({ mediaClass: "preview" }))).toMatchObject({ longEdgePx: 512, quality: 0.7, minQuality: 0.5, targetBytes: 80_000 });
  });
});
