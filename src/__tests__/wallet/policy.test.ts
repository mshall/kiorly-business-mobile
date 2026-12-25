import { validatePassDraft, MAX_PASS_LIFETIME_MS } from "../../../packages/wallet/src";
import { NOW, DAY, REF, appt, queue, member } from "./helpers";

const code = (d: unknown) => { const r = validatePassDraft(d, NOW); return r.ok ? "OK" : r.code; };

describe("pass payload policy: closed, PHI-free shape", () => {
  it("accepts the three kinds in their normal shape", () => { expect(code(appt())).toBe("OK"); expect(code(queue())).toBe("OK"); expect(code(member())).toBe("OK"); });
  it.each(["patientName", "name", "phone", "email", "doctor", "specialty", "diagnosis", "notes", "title", "location", "nationalId", "dob", "barcodeText"])("refuses an extra field %s", (k) => {
    expect(code(appt({ [k]: "x" }))).toBe("UNKNOWN_FIELD");
    expect(code(member({ [k]: "x" }))).toBe("UNKNOWN_FIELD");
  });
  it("refuses non-objects, arrays and unknown kinds", () => {
    for (const v of [null, undefined, 3, "x", [], () => 1]) expect(code(v)).toBe("BAD_SHAPE");
    expect(code({ ...appt(), kind: "prescription" })).toBe("BAD_KIND");
    expect(code({ ...appt(), kind: undefined })).toBe("BAD_KIND");
  });
  it("opaque reference: handle shape only, 20 to 64 characters, never digits only (phone or national id look-alikes)", () => {
    for (const bad of ["short", "a".repeat(19), "a".repeat(65), "has space aaaaaaaaaaaaaaaa", "john@example.com_aaaaaaaa", "01234567890123456789", "ref/with/slash/aaaaaaaa", "", 5, null]) expect(code(appt({ opaqueRef: bad }))).toBe("BAD_REF");
    for (const ok of ["a".repeat(20), "A".repeat(64), "ref_0123456789abcdefghjk", "a-b_c".repeat(8)]) expect(code(appt({ opaqueRef: ok }))).toBe("OK");
    expect(code({ ...appt(), opaqueRef: undefined })).toBe("BAD_REF");
  });
  it("appointment needs startsAt (integer ms), the other kinds must not have one", () => {
    const { startsAt: _s, ...noStart } = appt() as unknown as Record<string, unknown>;
    expect(code(noStart)).toBe("BAD_TIME");
    expect(code(queue({ startsAt: NOW + 1000 }))).toBe("BAD_TIME");
    expect(code(member({ startsAt: NOW + 1000 }))).toBe("BAD_TIME");
    expect(code(appt({ startsAt: 1.5 }))).toBe("BAD_TIME");
    expect(code(appt({ startsAt: "2030" }))).toBe("BAD_TIME");
    expect(code(appt({ startsAt: NaN }))).toBe("BAD_TIME");
    expect(code(appt({ expiresAt: NaN }))).toBe("BAD_TIME");
    expect(code(appt({ expiresAt: Infinity }))).toBe("BAD_TIME");
    expect(code({ ...queue(), expiresAt: undefined })).toBe("BAD_TIME");
  });
  it("expiry must be in the future and not before the start", () => {
    expect(code(queue({ expiresAt: NOW }))).toBe("EXPIRED");
    expect(code(queue({ expiresAt: NOW - 1 }))).toBe("EXPIRED");
    expect(code(queue({ expiresAt: NOW + 1 }))).toBe("OK");
    expect(code(appt({ startsAt: NOW + 3 * DAY, expiresAt: NOW + 3 * DAY - 1 }))).toBe("EXPIRED");
    expect(code(appt({ startsAt: NOW + 3 * DAY, expiresAt: NOW + 3 * DAY }))).toBe("OK");
  });
  it("lifetime caps per kind (a pass is never a permanent record of care)", () => {
    expect(MAX_PASS_LIFETIME_MS).toEqual({
      patient_identity_ref: 366 * DAY, passport_ref: 366 * DAY, appointment: 90 * DAY, membership: 366 * DAY, loyalty: 366 * DAY,
      provider_identification: 366 * DAY, facility_access: 7 * DAY, event_service: 90 * DAY, queue_ticket: DAY,
    });
    expect(code(queue({ expiresAt: NOW + DAY }))).toBe("OK");
    expect(code(queue({ expiresAt: NOW + DAY + 1 }))).toBe("TOO_LONG_LIVED");
    expect(code(appt({ startsAt: NOW + 89 * DAY, expiresAt: NOW + 90 * DAY }))).toBe("OK");
    expect(code(appt({ startsAt: NOW + 89 * DAY, expiresAt: NOW + 90 * DAY + 1 }))).toBe("TOO_LONG_LIVED");
    expect(code(member({ expiresAt: NOW + 366 * DAY }))).toBe("OK");
    expect(code(member({ expiresAt: NOW + 366 * DAY + 1 }))).toBe("TOO_LONG_LIVED");
  });
  it("results carry a code only, never the offending value", () => {
    const r = validatePassDraft(appt({ opaqueRef: "john@example.com_aaaaaaaa", patientName: "Jane Doe" }), NOW);
    expect(JSON.stringify(r)).not.toMatch(/john|Jane|example/);
  });
  it("does not trust inherited properties", () => {
    const o = Object.create({ patientName: "x" }); Object.assign(o, appt());
    expect(code(o)).toBe("OK");
    const q = Object.create({ startsAt: NOW + 1000 }); Object.assign(q, queue());
    expect(code(q)).toBe("OK");
    const inheritedKind = Object.create({ kind: "queue_ticket" }); Object.assign(inheritedKind, { opaqueRef: REF, expiresAt: NOW + 1000 });
    expect(code(inheritedKind)).toBe("BAD_KIND");
  });
  it("a REF constant sanity check", () => { expect(REF.length).toBeGreaterThanOrEqual(20); });
});
