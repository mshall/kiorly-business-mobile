import { NFC_LOCALES, NFC_MESSAGES, NFC_MESSAGE_KEYS, NFC_STRING_REVIEW_STATUS, messageForResult, nfcString } from "../../../packages/nfc/src";

describe("four-language strings", () => {
  it("every key in every language, non-empty, translated", () => {
    expect(NFC_LOCALES).toEqual(["ar", "en", "fr", "es"]);
    for (const l of NFC_LOCALES) { expect(Object.keys(NFC_MESSAGES[l]).sort()).toEqual([...NFC_MESSAGE_KEYS].sort()); for (const k of NFC_MESSAGE_KEYS) { const s = NFC_MESSAGES[l][k]; expect(s.trim().length).toBeGreaterThan(3); expect(s).not.toMatch(/\{|\}|TODO/); } }
    for (const l of ["ar", "fr", "es"] as const) for (const k of NFC_MESSAGE_KEYS) expect(NFC_MESSAGES[l][k]).not.toBe(NFC_MESSAGES.en[k]);
    for (const k of NFC_MESSAGE_KEYS) expect(NFC_MESSAGES.ar[k]).toMatch(/[\u0600-\u06FF]/);
  });
  it("review status and no health wording", () => {
    expect(NFC_STRING_REVIEW_STATUS).toEqual({ ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" });
    for (const l of NFC_LOCALES) for (const k of NFC_MESSAGE_KEYS) expect(NFC_MESSAGES[l][k]).not.toMatch(/diagnos|prescri|تشخيص|وصفة|diagnóstic/i);
  });
  it("status mapping and fallback to English", () => {
    const m = (s: { status: string; reason?: string; identityRef?: string }, k: keyof typeof NFC_MESSAGES.en) => expect(messageForResult(s as never, "en")).toBe(NFC_MESSAGES.en[k]);
    m({ status: "resolved", identityRef: "x" }, "nfc.read"); m({ status: "cancelled" }, "nfc.cancelled"); m({ status: "timeout" }, "nfc.timeout");
    m({ status: "invalid_tag", reason: "NO_HANDLE" }, "nfc.invalid_tag"); m({ status: "failed", reason: "PORT_FAILED" }, "nfc.failed"); m({ status: "failed", reason: "BUSY" }, "nfc.busy");
    m({ status: "unsupported", reason: "PLATFORM" }, "nfc.unsupported"); m({ status: "unavailable", reason: "NFC_OFF" }, "nfc.turn_on"); m({ status: "unavailable", reason: "UNKNOWN" }, "nfc.unavailable");
    m({ status: "disabled" }, "nfc.disabled"); m({ status: "unknown_identity" }, "nfc.unknown_identity");
    expect(messageForResult({ status: "cancelled" }, "fr")).toBe(NFC_MESSAGES.fr["nfc.cancelled"]);
    expect(nfcString("de" as never, "nfc.hold_near")).toBe(NFC_MESSAGES.en["nfc.hold_near"]);
  });
});
