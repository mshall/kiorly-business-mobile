import { WALLET_LOCALES, WALLET_MESSAGES, WALLET_MESSAGE_KEYS, WALLET_STRING_REVIEW_STATUS, messageForResult, passTitle, walletString, walletStringReviewStatus } from "../../../packages/wallet/src";

describe("four-language strings", () => {
  it("every key exists in every language, non-empty, no placeholders left, and differs from en outside names", () => {
    expect(WALLET_LOCALES).toEqual(["ar", "en", "fr", "es"]);
    for (const l of WALLET_LOCALES) for (const k of WALLET_MESSAGE_KEYS) { const s = WALLET_MESSAGES[l][k]; expect(typeof s).toBe("string"); expect(s.trim().length).toBeGreaterThan(3); expect(s).not.toMatch(/\{|\}|TODO/); }
    for (const l of ["ar", "fr", "es"] as const) for (const k of WALLET_MESSAGE_KEYS) expect({ l, k, same: WALLET_MESSAGES[l][k] === WALLET_MESSAGES.en[k] }).toEqual({ l, k, same: false });
    expect(Object.keys(WALLET_MESSAGES).sort()).toEqual(["ar", "en", "es", "fr"]);
    for (const l of WALLET_LOCALES) expect(Object.keys(WALLET_MESSAGES[l]).sort()).toEqual([...WALLET_MESSAGE_KEYS].sort());
  });
  it("Arabic strings contain Arabic script; no Latin-only Arabic", () => { for (const k of WALLET_MESSAGE_KEYS) expect(WALLET_MESSAGES.ar[k]).toMatch(/[\u0600-\u06FF]/); });
  it("review status: fr and es are machine drafts", () => { expect(WALLET_STRING_REVIEW_STATUS).toEqual({ ar: "DRAFT", en: "DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" }); });
  it("all WN-04 0.2.0 added string keys are flagged MACHINE_DRAFT in every locale including ar and en", () => {
    const newKeys = [
      "pass.title.patient_identity_ref", "pass.title.passport_ref", "pass.title.loyalty", "pass.title.provider_identification", "pass.title.facility_access", "pass.title.event_service",
      "wallet.preparing", "wallet.awaiting_install", "wallet.install_reported", "wallet.active", "wallet.updating", "wallet.expired", "wallet.revoked", "wallet.replaced",
      "wallet.revoke", "wallet.revoke_requested", "wallet.revoke_failed", "wallet.update", "wallet.update_requested", "wallet.update_unsupported", "wallet.update_failed", "wallet.status_unknown",
    ] as const;
    for (const k of newKeys) for (const l of WALLET_LOCALES) expect(walletStringReviewStatus(k, l)).toBe("MACHINE_DRAFT");
  });
  it("strings never mention health details, names or the pass content", () => { for (const l of WALLET_LOCALES) for (const k of WALLET_MESSAGE_KEYS) expect(WALLET_MESSAGES[l][k]).not.toMatch(/diagnos|patient|doctor|prescri|medic|تشخيص|مريض|طبيب|وصفة|diagnóstic|paciente|médico|patient|médecin/i); });
  it("result mapping", () => {
    expect(messageForResult({ status: "added", provider: "apple_wallet" }, "en")).toBe(WALLET_MESSAGES.en["wallet.added"]);
    expect(messageForResult({ status: "already_added", provider: "apple_wallet" }, "fr")).toBe(WALLET_MESSAGES.fr["wallet.already_added"]);
    expect(messageForResult({ status: "cancelled", provider: "apple_wallet" }, "es")).toBe(WALLET_MESSAGES.es["wallet.cancelled"]);
    expect(messageForResult({ status: "failed", provider: "apple_wallet", reason: "PORT_FAILED", fallback: "in_app_code" }, "ar")).toBe(WALLET_MESSAGES.ar["wallet.failed"]);
    expect(messageForResult({ status: "unsupported", reason: "PLATFORM", fallback: "in_app_code" }, "en")).toBe(WALLET_MESSAGES.en["wallet.unsupported"]);
    expect(messageForResult({ status: "unavailable", provider: "apple_wallet", reason: "WALLET_NOT_READY", fallback: "in_app_code" }, "en")).toBe(WALLET_MESSAGES.en["wallet.unavailable"]);
    expect(messageForResult({ status: "disabled", fallback: "in_app_code" }, "en")).toBe(WALLET_MESSAGES.en["wallet.disabled"]);
    expect(messageForResult({ status: "invalid", reason: "BAD_REF" }, "en")).toBe(WALLET_MESSAGES.en["wallet.invalid"]);
  });
  it("unknown locale falls back to English explicitly, titles per kind", () => {
    expect(walletString("de" as never, "wallet.added")).toBe(WALLET_MESSAGES.en["wallet.added"]);
    expect(passTitle("appointment", "en")).toBe(WALLET_MESSAGES.en["pass.title.appointment"]);
    expect(passTitle("queue_ticket", "ar")).toBe(WALLET_MESSAGES.ar["pass.title.queue_ticket"]);
    expect(passTitle("membership", "fr")).toBe(WALLET_MESSAGES.fr["pass.title.membership"]);
  });
});
