import { validatePassDraft, MAX_PASS_LIFETIME_MS, PASS_KINDS, WALLET_TEMPLATE_IDS } from "../../../packages/wallet/src";
import { NOW, DAY, REF } from "./helpers";

const draft = (kind: string, over: Record<string, unknown> = {}): Record<string, unknown> => {
  const base: Record<string, unknown> = { kind, opaqueRef: kind === "passport_ref" ? "kq2_0123456789abcdefgh" : REF, expiresAt: NOW + 12 * 3_600_000 };
  if (kind === "appointment" || kind === "event_service") base.startsAt = NOW + 3_600_000;
  return { ...base, ...over };
};

describe("WN-04 closed pass templates (9 templates = contracts WALLET_TEMPLATE_IDS)", () => {
  it("PASS_KINDS matches WALLET_TEMPLATE_IDS and contains all 9 ids", () => {
    expect(PASS_KINDS).toEqual(WALLET_TEMPLATE_IDS);
    expect(WALLET_TEMPLATE_IDS).toHaveLength(9);
    for (const k of ["patient_identity_ref", "passport_ref", "appointment", "membership", "loyalty", "provider_identification", "facility_access", "event_service", "queue_ticket"]) {
      expect(WALLET_TEMPLATE_IDS).toContain(k);
    }
  });

  it("every template validates in its normal shape and refuses unknown fields", () => {
    for (const k of WALLET_TEMPLATE_IDS) {
      expect(validatePassDraft(draft(k), NOW)).toMatchObject({ ok: true });
      for (const f of ["patientName", "name", "phone", "clinic", "doctor", "location", "amount", "currency", "balance", "title", "licenceNumber", "status"]) {
        const r = validatePassDraft(draft(k, { [f]: "x" }), NOW);
        expect(r).toEqual({ ok: false, code: "UNKNOWN_FIELD" });
      }
    }
  });

  it("lifetime caps match design section 3 and keep 90 / 366 / 1 day existing caps", () => {
    expect(MAX_PASS_LIFETIME_MS).toEqual({
      patient_identity_ref: 366 * DAY,
      passport_ref: 366 * DAY,
      appointment: 90 * DAY,
      membership: 366 * DAY,
      loyalty: 366 * DAY,
      provider_identification: 366 * DAY,
      facility_access: 7 * DAY,
      event_service: 90 * DAY,
      queue_ticket: DAY,
    });
    for (const k of WALLET_TEMPLATE_IDS) {
      const cap = MAX_PASS_LIFETIME_MS[k];
      const expBase = NOW + cap;
      expect(validatePassDraft(draft(k, { expiresAt: expBase }), NOW)).toMatchObject({ ok: true });
      expect(validatePassDraft(draft(k, { expiresAt: expBase + 1 }), NOW)).toEqual({ ok: false, code: "TOO_LONG_LIVED" });
    }
  });

  it("startsAt required only for appointment and event_service and refused for all other 7 templates", () => {
    for (const k of WALLET_TEMPLATE_IDS) {
      if (k === "appointment" || k === "event_service") {
        const d = draft(k) as Record<string, unknown>;
        delete d.startsAt;
        expect(validatePassDraft(d, NOW)).toEqual({ ok: false, code: "BAD_TIME" });
      } else {
        expect(validatePassDraft(draft(k, { startsAt: NOW + 1000 }), NOW)).toEqual({ ok: false, code: "BAD_TIME" });
      }
    }
  });

  it("passport_ref accepts kq2_ opaque refs; other templates keep 20..64 ref rule; never-eligible kinds refused", () => {
    expect(validatePassDraft(draft("passport_ref", { opaqueRef: "kq2_01JF3ZW000" }), NOW)).toMatchObject({ ok: true });
    expect(validatePassDraft(draft("passport_ref", { opaqueRef: "short" }), NOW)).toEqual({ ok: false, code: "BAD_REF" });
    expect(validatePassDraft(draft("appointment", { opaqueRef: "kq2_01JF3ZW000" }), NOW)).toEqual({ ok: false, code: "BAD_REF" });
    for (const k of ["receipt", "payment_reference", "document", "insurance", "money", "clinical", "prescription"]) {
      expect(validatePassDraft(draft(k), NOW)).toEqual({ ok: false, code: "BAD_KIND" });
    }
  });
});
