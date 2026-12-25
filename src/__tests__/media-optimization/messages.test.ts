import { MEDIA_LOCALES, MEDIA_MESSAGES, MEDIA_MESSAGE_KEYS, MEDIA_STRING_REVIEW_STATUS, mediaString, messageForResult } from "../../../packages/media-optimization/src";

describe("four-language strings", () => {
  it("every key exists in every language, non-empty, no placeholders left, and differs from en", () => {
    expect(MEDIA_LOCALES).toEqual(["ar", "en", "fr", "es"]);
    for (const l of MEDIA_LOCALES) for (const k of MEDIA_MESSAGE_KEYS) { const s = MEDIA_MESSAGES[l][k]; expect(typeof s).toBe("string"); expect(s.trim().length).toBeGreaterThan(3); expect(s).not.toMatch(/\{|\}|TODO/); }
    for (const l of ["ar", "fr", "es"] as const) for (const k of MEDIA_MESSAGE_KEYS) expect({ l, k, same: MEDIA_MESSAGES[l][k] === MEDIA_MESSAGES.en[k] }).toEqual({ l, k, same: false });
    for (const l of MEDIA_LOCALES) expect(Object.keys(MEDIA_MESSAGES[l]).sort()).toEqual([...MEDIA_MESSAGE_KEYS].sort());
  });
  it("Arabic strings contain Arabic script", () => { for (const k of MEDIA_MESSAGE_KEYS) expect(MEDIA_MESSAGES.ar[k]).toMatch(/[\u0600-\u06FF]/); });
  it("review status: fr and es are machine drafts", () => { expect(MEDIA_STRING_REVIEW_STATUS).toEqual({ ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" }); });
  it("result mapping", () => {
    const m = (r: Parameters<typeof messageForResult>[0], l: "en" | "ar" | "fr" | "es", k: keyof (typeof MEDIA_MESSAGES)["en"]) => expect(messageForResult(r, l)).toBe(MEDIA_MESSAGES[l][k]);
    m({ status: "optimized" }, "en", "media.optimized");
    m({ status: "unchanged", reason: "ALREADY_WITHIN_BUDGET" }, "fr", "media.unchanged");
    m({ status: "unchanged", reason: "CLINICAL_ORIGINAL" }, "es", "media.clinical_unchanged");
    m({ status: "best_effort" }, "ar", "media.best_effort");
    m({ status: "too_large" }, "en", "media.too_large");
    m({ status: "unsupported", reason: "NO_ENCODER" }, "en", "media.unsupported");
    m({ status: "disabled" }, "en", "media.disabled");
    m({ status: "invalid", reason: "BAD_DIMENSIONS" }, "en", "media.invalid");
    m({ status: "failed", reason: "ENCODER_FAILED" }, "en", "media.failed");
  });
  it("unknown locale falls back to English explicitly", () => { expect(mediaString("de" as never, "media.optimized")).toBe(MEDIA_MESSAGES.en["media.optimized"]); expect(mediaString("fr", "media.optimized")).toBe(MEDIA_MESSAGES.fr["media.optimized"]); });
  it("strings say nothing about the picture content", () => { for (const l of MEDIA_LOCALES) for (const k of MEDIA_MESSAGE_KEYS) expect(MEDIA_MESSAGES[l][k]).not.toMatch(/diagnos|patient|wound|تشخيص|مريض|جرح|diagnóstic|paciente|plaie/i); });
});
