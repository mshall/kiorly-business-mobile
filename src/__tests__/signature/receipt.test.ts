import { RECEIPT_LABEL, LEGAL_EQUIVALENCE, SignatureError, buildReceipt, contentHash, isOpaqueId, verifyReceipt, assertReceipt, type BuildReceiptInput, type ConsentReceipt } from "../../../packages/signature/src";
import { syntheticSignature } from "../../../packages/signature/src/testing";

import { base, TEXT, SUBJECT } from "./fixtures";
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SignatureError).code; } return null; };
const drawn = () => base({ method: "DRAWN_MARK", strokes: syntheticSignature({ width: 600, height: 200 }, { pressure: true, time: true }) });

describe("receipt shape", () => {
  it("records who, what, when, version, locale and the content hash", () => {
    const r = buildReceipt(base());
    expect(r).toMatchObject({
      schema: "kiorly.consent-receipt/1", subjectRef: SUBJECT, signer: { role: "SUBJECT", ref: SUBJECT }, purpose: "RECORD_SHARING", scopes: ["demographics", "results"],
      document: { documentId: "record-sharing", version: "3", locale: "en", contentHash: contentHash(TEXT) }, method: "TAP_ACKNOWLEDGE", recordedAt: "2026-12-26T10:00:00.123Z",
      label: RECEIPT_LABEL, legalEquivalence: LEGAL_EQUIVALENCE,
    });
    expect(r.receiptHash).toMatch(/^[0-9a-f]{64}$/);
    expect(r.ink).toBeUndefined();
  });
  it("is deterministic and carries a recorded acknowledgement label, never a legal one", () => {
    expect(buildReceipt(base())).toEqual(buildReceipt(base()));
    const r = buildReceipt(base());
    expect(r.label).toBe("RECORDED_ACKNOWLEDGEMENT");
    expect(r.legalEquivalence).toBe("NOT_ASSESSED");
    expect(JSON.stringify(r)).not.toMatch(/legally binding|legal signature|qualified/i);
  });
  it("a drawn mark keeps a digest and counts and none of the points", () => {
    const input = drawn();
    const r = buildReceipt(input);
    expect(r.ink).toMatchObject({ strokeCount: 2, pointCount: 80 });
    expect(r.ink!.strokeDigest).toMatch(/^[0-9a-f]{64}$/);
    const json = JSON.stringify(r);
    const p = input.strokes!.strokes[0].points[7];
    expect(json).not.toContain(`"x":${p.x}`);
    expect(json).not.toMatch(/"points"|"strokes"|"pressure"/);
    expect(Object.keys(r.ink!).sort()).toEqual(["bbox", "pointCount", "strokeCount", "strokeDigest"]);
  });
  it("supports a guardian signer and a witness, and an expiry", () => {
    const r = buildReceipt(base({ signer: { role: "GUARDIAN", ref: "guard_55aa77bb99" }, witnessRef: "staff_11bb22cc33", capturedByRef: "staff_11bb22cc33", expiresAtMs: Date.UTC(2027, 11, 26) }));
    expect(r.signer.role).toBe("GUARDIAN"); expect(r.expiresAt).toBe("2027-12-26T00:00:00.000Z");
  });
  it("supports all four locales with the text of that locale", () => {
    const hashes = new Set<string>();
    for (const [locale, text] of [["en", "I agree."], ["ar", "أوافق."], ["fr", "J'accepte."], ["es", "Acepto."]] as const) hashes.add(buildReceipt(base({ document: { documentId: "record-sharing", version: "3", locale, text } })).document.contentHash);
    expect(hashes.size).toBe(4);
  });
});

describe("what a receipt may contain", () => {
  it("accepts opaque ids and rejects name, e-mail, phone and national-id shaped values", () => {
    for (const ok of ["subj_7f3a9c21d4", "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", "org:ab12cd34"]) expect(isOpaqueId(ok)).toBe(true);
    for (const bad of ["Mohamed Ali", "a@b.example", "01012345678", "012-345-6789", "29801011234567", "x", "has space 12345", "12345678-1234-1234-123-12345678"]) expect(isOpaqueId(bad)).toBe(false);
    expect(code(() => buildReceipt(base({ subjectRef: "john.doe@example.org", signer: { role: "SUBJECT", ref: "john.doe@example.org" } })))).toBe("ID_INVALID");
    expect(code(() => buildReceipt(base({ subjectRef: "01012345678", signer: { role: "SUBJECT", ref: "01012345678" } })))).toBe("ID_INVALID");
  });
  it("has no free-text field: purpose, scope and document ids are patterned codes", () => {
    expect(code(() => buildReceipt(base({ purpose: "record sharing for Ahmed" })))).toBe("FIELD_INVALID");
    expect(code(() => buildReceipt(base({ scopes: ["diagnosis of X"] })))).toBe("FIELD_INVALID");
    expect(code(() => buildReceipt(base({ document: { documentId: "has space", version: "1", locale: "en", text: TEXT } })))).toBe("FIELD_INVALID");
  });
  it("refuses an unknown extra field on verification (it could carry free text)", () => {
    const r = { ...buildReceipt(base()), note: "patient has condition" } as unknown as ConsentReceipt;
    expect(verifyReceipt(r)).toMatchObject({ ok: false, failures: ["SHAPE"] });
  });
});

describe("builder rules", () => {
  it("a subject must sign as themself and a guardian as someone else", () => {
    expect(code(() => buildReceipt(base({ signer: { role: "SUBJECT", ref: "other_1234567" } })))).toBe("FIELD_INVALID");
    expect(code(() => buildReceipt(base({ signer: { role: "GUARDIAN", ref: SUBJECT } })))).toBe("FIELD_INVALID");
    expect(code(() => buildReceipt(base({ signer: { role: "STAFF", ref: "staff_11bb22cc33" } })))).toBe("FIELD_INVALID");
  });
  it("a drawn mark needs valid ink and a tap acknowledgement forbids it", () => {
    expect(code(() => buildReceipt(base({ method: "DRAWN_MARK" })))).toBe("INK_REQUIRED");
    expect(code(() => buildReceipt(base({ method: "DRAWN_MARK", strokes: { surface: { width: 600, height: 200 }, strokes: [{ points: [{ x: 1, y: 1 }] }] } })))).toBe("INK_INVALID");
    expect(code(() => buildReceipt(base({ strokes: syntheticSignature() })))).toBe("INK_NOT_ALLOWED");
  });
  it("rejects bad times, locales and consent text", () => {
    expect(code(() => buildReceipt(base({ recordedAtMs: NaN })))).toBe("TIME_INVALID");
    expect(code(() => buildReceipt(base({ recordedAtMs: 1.5 })))).toBe("TIME_INVALID");
    expect(code(() => buildReceipt(base({ expiresAtMs: Date.UTC(2026, 0, 1) })))).toBe("TIME_INVALID");
    expect(code(() => buildReceipt(base({ document: { documentId: "d1", version: "1", locale: "de" as never, text: TEXT } })))).toBe("LOCALE_UNSUPPORTED");
    expect(code(() => buildReceipt(base({ document: { documentId: "d1", version: "1", locale: "en", text: "  " } })))).toBe("CONTENT_INVALID");
  });
});

describe("integrity verification (integrity only)", () => {
  const receipt = buildReceipt(drawn());
  it("passes for an untouched receipt and for the same text, and says it proves integrity only", () => {
    expect(verifyReceipt(receipt)).toEqual({ ok: true, scope: "INTEGRITY_ONLY", failures: [] });
    expect(verifyReceipt(receipt, { documentText: TEXT.replace(/\n/g, "\r\n") }).ok).toBe(true);
    expect(() => assertReceipt(receipt)).not.toThrow();
  });
  it("fails when the text differs", () => {
    expect(verifyReceipt(receipt, { documentText: TEXT + " Also, anything else." })).toMatchObject({ ok: false, failures: ["CONTENT_HASH"] });
    expect(verifyReceipt(receipt, { documentText: "" }).failures).toEqual(["CONTENT_HASH"]);
  });
  it.each<[string, (r: ConsentReceipt) => ConsentReceipt]>([
    ["subject", (r) => ({ ...r, subjectRef: "subj_other12345", signer: { role: "SUBJECT", ref: "subj_other12345" } })],
    ["purpose", (r) => ({ ...r, purpose: "AI_PROCESSING" })],
    ["scopes", (r) => ({ ...r, scopes: ["results", "demographics", "specimen"].sort() })],
    ["recordedAt", (r) => ({ ...r, recordedAt: "2026-12-26T10:00:00.124Z" })],
    ["document version", (r) => ({ ...r, document: { ...r.document, version: "4" } })],
    ["document locale", (r) => ({ ...r, document: { ...r.document, locale: "fr" } })],
    ["content hash", (r) => ({ ...r, document: { ...r.document, contentHash: "0".repeat(64) } })],
    ["ink digest", (r) => ({ ...r, ink: { ...r.ink!, strokeDigest: "f".repeat(64) } })],
    ["ink count", (r) => ({ ...r, ink: { ...r.ink!, strokeCount: 9 } })],
    ["tenant", (r) => ({ ...r, tenantRef: "org_zz99yy88xx" })],
    ["expiry", (r) => ({ ...r, expiresAt: "2099-01-01T00:00:00.000Z" })],
  ])("detects a change to %s", (_n, mutate) => {
    const v = verifyReceipt(mutate(receipt));
    expect(v.ok).toBe(false);
    expect(() => assertReceipt(mutate(receipt))).toThrow(SignatureError);
  });
  it("cannot be repaired by editing only the label or the legal field", () => {
    expect(verifyReceipt({ ...receipt, legalEquivalence: "ASSESSED" as never }).ok).toBe(false);
    expect(verifyReceipt({ ...receipt, label: "LEGALLY_BINDING_SIGNATURE" as never }).ok).toBe(false);
  });
});
