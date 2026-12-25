import {
  copyTextToClipboard, readAndValidatePaste, validatePastedText, createPasteGesture, isExplicitPasteGesture,
  type ExplicitPasteGesture, type PasteSchema,
} from "../../../packages/device-capabilities/src";
import { createClipboardReaderSpy, createClipboardWriterSpy } from "../../../packages/device-capabilities/src/testing";

const SENTINEL = "PHI_SECRET_CLIPBOARD_998877XYZ";

describe("clipboard copy helper (port-based, non-echoing)", () => {
  it("copies via writer port on explicit call and emits only code-level events (never text or length)", async () => {
    const w = createClipboardWriterSpy();
    const events: unknown[] = [];
    const r = await copyTextToClipboard({ text: "contact-mrn-12345" }, w, { onEvent: (e) => events.push(e) });
    expect(r.status).toBe("copied");
    expect(w.calls).toEqual(["contact-mrn-12345"]);
    expect(JSON.stringify(events)).not.toContain("contact-mrn-12345");
    expect(JSON.stringify(events)).not.toContain("14");
  });

  it("rejects empty or over-limit text before calling writer", async () => {
    const w = createClipboardWriterSpy();
    expect((await copyTextToClipboard({ text: "" }, w)).status).toBe("invalid");
    expect((await copyTextToClipboard({ text: "x".repeat(5000) }, w)).status).toBe("invalid");
    expect(w.calls).toHaveLength(0);
  });

  it("missing writer returns explicit unsupported (absence-as-default)", async () => {
    expect((await copyTextToClipboard({ text: "abc" }, null)).status).toBe("unsupported");
    expect((await copyTextToClipboard({ text: "abc" }, undefined)).status).toBe("unsupported");
  });

  it("writer false or writer error (even with secret in error message) returns clean failed result without error leakage", async () => {
    const wFalse = createClipboardWriterSpy(undefined, { result: false });
    const r1 = await copyTextToClipboard({ text: SENTINEL }, wFalse);
    expect(r1.status).toBe("failed");
    expect(JSON.stringify(r1)).not.toContain(SENTINEL);

    const events: unknown[] = [];
    const wThrow = createClipboardWriterSpy(undefined, { error: new Error(`native failed: ${SENTINEL}`) });
    const r2 = await copyTextToClipboard({ text: SENTINEL }, wThrow, { onEvent: (e) => events.push(e) });
    expect(r2).toMatchObject({ status: "failed", reason: "clipboard_write_failed" });
    expect("error" in r2).toBe(false);
    expect(JSON.stringify(r2)).not.toContain("PHI_SECRET");
    expect(JSON.stringify(events)).not.toContain("PHI_SECRET");
  });

  it("kill switch off returns disabled without calling writer and without touching prior clipboard content", async () => {
    const w = createClipboardWriterSpy("prior-clipboard-value");
    const r = await copyTextToClipboard({ text: "new" }, w, { isEnabled: () => false });
    expect(r.status).toBe("disabled");
    expect(w.calls).toHaveLength(0);
    expect(w.currentValue()).toBe("prior-clipboard-value");
  });

  it("sensitive copy carries advisory clear hint without text", async () => {
    const w = createClipboardWriterSpy();
    const r = await copyTextToClipboard({ text: "123456", kind: "sensitive" }, w);
    expect(r.status).toBe("copied");
    if (r.status === "copied") expect(r.suggestedClearAfterMs).toBeGreaterThan(0);
  });
});

describe("user-initiated paste: type-level and runtime gesture enforcement", () => {
  it("compiles only with a real ExplicitPasteGesture token (@ts-expect-error guards prove invalid calls fail tsc)", () => {
    const schema: PasteSchema = { kind: "text" };
    // @ts-expect-error plain object is not a brand-bearing ExplicitPasteGesture
    void readAndValidatePaste({ gesture: {}, schema, reader: async () => "x" });
    // @ts-expect-error missing gesture key does not typecheck
    void readAndValidatePaste({ schema, reader: async () => "x" });
    // @ts-expect-error gesture string is not a token
    void readAndValidatePaste({ gesture: "yes", schema, reader: async () => "x" });
  });

  it("forged runtime gesture is refused with gesture_required and ZERO reader calls", async () => {
    const reader = createClipboardReaderSpy(SENTINEL);
    const forged = { gesture: {} as unknown as ExplicitPasteGesture, schema: { kind: "text" } as PasteSchema, reader };
    const r = await readAndValidatePaste(forged);
    expect(r).toMatchObject({ status: "refused", reason: "gesture_required" });
    expect(reader.calls).toBe(0);
  });

  it("null/undefined gesture is refused without touching reader", async () => {
    for (const g of [null, undefined]) {
      const reader = createClipboardReaderSpy("1234");
      const r = await readAndValidatePaste({ gesture: g as unknown as ExplicitPasteGesture, schema: { kind: "digits" }, reader });
      expect(r.status).toBe("refused");
      expect(reader.calls).toBe(0);
    }
  });

  it("gesture tokens are SINGLE-USE: a second read with the same token is refused with zero extra reader calls", async () => {
    const reader = createClipboardReaderSpy("5678");
    const g = createPasteGesture();
    expect(isExplicitPasteGesture(g)).toBe(true);
    const r1 = await readAndValidatePaste({ gesture: g, schema: { kind: "digits" }, reader });
    expect(r1).toMatchObject({ status: "ok", value: "5678" });
    const r2 = await readAndValidatePaste({ gesture: g, schema: { kind: "digits" }, reader });
    expect(r2).toMatchObject({ status: "refused", reason: "gesture_required" });
    expect(isExplicitPasteGesture(g)).toBe(false);
    expect(reader.calls).toBe(1);
  });

  it("concurrent reuse of one gesture token in Promise.all still performs at most ONE clipboard read", async () => {
    const reader = createClipboardReaderSpy("777");
    const g = createPasteGesture();
    const [a, b] = await Promise.all([
      readAndValidatePaste({ gesture: g, schema: { kind: "digits" }, reader }),
      readAndValidatePaste({ gesture: g, schema: { kind: "digits" }, reader }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual(["ok", "refused"]);
    expect(reader.calls).toBe(1);
  });

  it("empty or null clipboard returns explicit empty outcome (covers iOS denied-paste-prompt empty value case)", async () => {
    for (const v of [null, "", "   "]) {
      const r = await readAndValidatePaste({ gesture: createPasteGesture(), schema: { kind: "text" }, reader: createClipboardReaderSpy(v) });
      expect(r.status).toBe("empty");
    }
  });

  it("kill switch off refuses before touching reader", async () => {
    const reader = createClipboardReaderSpy("1234");
    const r = await readAndValidatePaste({ gesture: createPasteGesture(), schema: { kind: "digits" }, reader }, { isEnabled: () => false });
    expect(r).toMatchObject({ status: "refused", reason: "disabled" });
    expect(reader.calls).toBe(0);
  });

  it("reader throwing an error containing clipboard content returns failed with NO original message or error object leaked", async () => {
    const events: unknown[] = [];
    const reader = createClipboardReaderSpy(undefined, { error: new Error(`clipboard content was ${SENTINEL}`) });
    const r = await readAndValidatePaste({ gesture: createPasteGesture(), schema: { kind: "digits" }, reader }, { onEvent: (e) => events.push(e) });
    expect(r).toMatchObject({ status: "failed", reason: "clipboard_read_failed" });
    expect("error" in r).toBe(false);
    expect("value" in r).toBe(false);
    expect(JSON.stringify(r)).not.toContain("PHI_SECRET");
    expect(JSON.stringify(r)).not.toContain("998877");
    expect(JSON.stringify(events)).not.toContain("PHI_SECRET");
    expect(JSON.stringify(events)).not.toContain("998877");
  });
});

describe("paste validation rules (pure validator and async wrapper; never echo content)", () => {
  it("digits normalizes Arabic/Persian/fullwidth digits to ASCII and strips allowed separators", async () => {
    const r = await readAndValidatePaste({ gesture: createPasteGesture(), schema: { kind: "digits", exactLength: 5, allowSeparators: true }, reader: createClipboardReaderSpy("٠١٢-٣٤") });
    expect(r).toMatchObject({ status: "ok", value: "01234" });
  });

  it("digits rejects letters with invalid_characters and never includes raw or partial value in rejection", async () => {
    const events: unknown[] = [];
    const r = await readAndValidatePaste({ gesture: createPasteGesture(), schema: { kind: "digits" }, reader: createClipboardReaderSpy(SENTINEL) }, { onEvent: (e) => events.push(e) });
    expect(r).toMatchObject({ status: "rejected", reason: "invalid_characters" });
    expect("value" in r).toBe(false);
    expect(JSON.stringify(r)).not.toContain("PHI");
    expect(JSON.stringify(r)).not.toContain("998877");
    expect(JSON.stringify(events)).not.toContain("PHI");
    expect(JSON.stringify(events)).not.toContain("998877");
  });

  it("pure validatePastedText checks length bounds, exactLength and separator rules deterministically", () => {
    expect(validatePastedText({ kind: "digits", minLength: 4, maxLength: 6 }, "12").status).toBe("rejected");
    expect(validatePastedText({ kind: "digits", minLength: 4, maxLength: 6 }, "1234").status).toBe("ok");
    expect(validatePastedText({ kind: "digits", minLength: 4, maxLength: 6 }, "1234567").status).toBe("rejected");
    expect(validatePastedText({ kind: "digits", allowSeparators: false }, "12-34").status).toBe("rejected");
    expect(validatePastedText({ kind: "digits", exactLength: 4 }, "12345").status).toBe("rejected");
  });

  it("text schema enforces multiline and control character guards and length bounds", () => {
    expect(validatePastedText({ kind: "text", allowMultiline: false }, "line1\nline2")).toMatchObject({ status: "rejected", reason: "multiline_not_allowed" });
    expect(validatePastedText({ kind: "text", allowMultiline: true }, "line1\nline2").status).toBe("ok");
    const bell = String.fromCharCode(7);
    expect(validatePastedText({ kind: "text" }, `abc${bell}def`)).toMatchObject({ status: "rejected", reason: "invalid_characters" });
    expect(validatePastedText({ kind: "text", minLength: 5 }, "abc")).toMatchObject({ status: "rejected", reason: "too_short" });
    expect(validatePastedText({ kind: "text", maxLength: 2 }, "abcd")).toMatchObject({ status: "rejected", reason: "too_long" });
    expect(validatePastedText({ kind: "text", trim: true }, "  ok  ")).toMatchObject({ status: "ok", value: "ok" });
  });

  it("code schema enforces fixed length and charset (hex normalized to uppercase)", () => {
    expect(validatePastedText({ kind: "code", length: 6, charset: "hex" }, "a1b2c3")).toMatchObject({ status: "ok", value: "A1B2C3" });
    expect(validatePastedText({ kind: "code", length: 6, charset: "hex" }, "zzzzzz")).toMatchObject({ status: "rejected", reason: "invalid_characters" });
    expect(validatePastedText({ kind: "code", length: 6, charset: "alphanumeric" }, "AbC123")).toMatchObject({ status: "ok", value: "AbC123" });
    expect(validatePastedText({ kind: "code", length: 4, charset: "digits" }, "12")).toMatchObject({ status: "rejected", reason: "wrong_length" });
  });
});
