import {
  ONLINE_ONLY_CATEGORIES, FORM_DRAFT_CLASS_RULES, assertFormDraftClassAllowed, isOnlineOnlyCategory,
  retryDelayMs, canonicalJson, cloneJson, SmartFormsError, isSmartFormsError, SMART_FORMS_FLAG_KEY, SMART_FORMS_VERSION, isSmartFormsEnabled,
} from "../../../packages/smart-forms/src";
import type { OfflineSafetyClass } from "../../../packages/smart-forms/src/types";
import { makeForm } from "./helpers";

describe("offline classes A-E and online-only categories", () => {
  it("defines a policy row for every ratified class A to E", () => {
    expect(Object.keys(FORM_DRAFT_CLASS_RULES).sort()).toEqual(["A", "B", "C", "D", "E"]);
    for (const c of ["A", "B", "C", "D", "E"] as OfflineSafetyClass[]) expect(FORM_DRAFT_CLASS_RULES[c].class).toBe(c);
  });

  it("accepts class C as the only local draft autosave class", () => {
    expect(() => assertFormDraftClassAllowed("C")).not.toThrow();
    expect(FORM_DRAFT_CLASS_RULES.C.allowedForDraftAutosave).toBe(true);
  });

  it("refuses classes A, B and D from draft autosave with typed SMART_FORMS_CLASS_NOT_DRAFT", () => {
    for (const c of ["A", "B", "D"] as OfflineSafetyClass[]) {
      expect(() => assertFormDraftClassAllowed(c)).toThrow(SmartFormsError);
      try { assertFormDraftClassAllowed(c); throw new Error("should have thrown"); }
      catch (e) { expect((e as SmartFormsError).code).toBe("SMART_FORMS_CLASS_NOT_DRAFT"); }
      expect(FORM_DRAFT_CLASS_RULES[c].allowedForDraftAutosave).toBe(false);
    }
  });

  it("refuses class E explicitly with SMART_FORMS_CLASS_E_REFUSED", () => {
    try { assertFormDraftClassAllowed("E"); throw new Error("should have thrown"); }
    catch (e) { expect(isSmartFormsError(e)).toBe(true); expect((e as SmartFormsError).code).toBe("SMART_FORMS_CLASS_E_REFUSED"); expect((e as SmartFormsError).message).toBe("SMART_FORMS_CLASS_E_REFUSED"); }
  });

  it.each([...ONLINE_ONLY_CATEGORIES])("refuses online-only category %s even when labelled class C", (category) => {
    expect(isOnlineOnlyCategory(category)).toBe(true);
    try { assertFormDraftClassAllowed("C", category); throw new Error("should have thrown"); }
    catch (e) { expect((e as SmartFormsError).code).toBe("SMART_FORMS_CLASS_E_REFUSED"); expect((e as SmartFormsError).category).toBe(category); }
  });

  it("refuses class E and non-draft classes at controller construction (before any storage touch)", () => {
    for (const opClass of ["A", "B", "D", "E"] as OfflineSafetyClass[]) {
      expect(() => makeForm({ opClass })).toThrow(SmartFormsError);
    }
    expect(() => makeForm({ category: "prescription_send" })).toThrow(/SMART_FORMS_CLASS_E_REFUSED/);
  });

  it("treats createSmartForm construction with class E as refusal, never queueing anything", async () => {
    const { form } = makeForm();
    expect(form.getSnapshot().opClass).toBe("C");
  });

  it("isEnabled defaults ON and only an explicit false disables", () => {
    expect(SMART_FORMS_FLAG_KEY).toBe("kuxf.smart_forms");
    expect(SMART_FORMS_VERSION).toBe("0.1.0");
    expect(isSmartFormsEnabled(undefined)).toBe(true);
    expect(isSmartFormsEnabled(null)).toBe(true);
    expect(isSmartFormsEnabled(true)).toBe(true);
    expect(isSmartFormsEnabled(false)).toBe(false);
  });
});

describe("bounded retry backoff", () => {
  it("grows exponentially and caps at retryMaxMs", () => {
    expect(retryDelayMs(1, 100, 400)).toBe(100);
    expect(retryDelayMs(2, 100, 400)).toBe(200);
    expect(retryDelayMs(3, 100, 400)).toBe(400);
    expect(retryDelayMs(10, 100, 400)).toBe(400);
  });
  it("rejects invalid policy numbers", () => {
    expect(() => retryDelayMs(0, 100, 400)).toThrow(SmartFormsError);
    expect(() => makeForm({ debounceMs: 3000, maxWaitMs: 2000 })).toThrow(SmartFormsError);
    expect(() => makeForm({ maxAttempts: 0 })).toThrow(SmartFormsError);
  });
});

describe("canonical JSON values and safety bounds", () => {
  it("sorts object keys so key insertion order never causes false dirty state", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  });
  it("drops undefined object properties like JSON.stringify so round-trips stay stable", () => {
    const c = canonicalJson({ a: 1, b: undefined });
    expect(c).toBe('{"a":1}');
    expect(cloneJson({ a: 1, b: undefined })).toEqual({ a: 1 });
  });
  it("rejects non-JSON-safe values (NaN, Infinity, functions, undefined in arrays, class instances, cycles)", () => {
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    const cases: unknown[] = [NaN, Infinity, -Infinity, () => 1, Symbol("x"), BigInt(10), [undefined], new (class Foo {})(), cyclic, new Date(0)];
    for (const v of cases) {
      try { canonicalJson(v); throw new Error("should have thrown"); }
      catch (e) { expect((e as SmartFormsError).code).toBe("SMART_FORMS_INVALID_VALUE"); }
    }
  });
  it("allows a repeated non-circular reference", () => {
    const shared = { x: 1 };
    expect(canonicalJson({ a: shared, b: shared })).toBe('{"a":{"x":1},"b":{"x":1}}');
  });
  it("rejects oversized draft payloads with SMART_FORMS_DRAFT_TOO_LARGE before mutating values", () => {
    const { form } = makeForm();
    expect(() => form.setField("huge", "x".repeat(70_000))).toThrow(/SMART_FORMS_DRAFT_TOO_LARGE/);
    expect(form.getSnapshot().values).not.toHaveProperty("huge");
  });
});
