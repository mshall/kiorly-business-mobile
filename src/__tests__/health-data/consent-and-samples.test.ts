import {
  HEALTH_TYPES, HEALTH_LOCALES, HEALTH_MESSAGE_KEYS, HEALTH_MESSAGES, HEALTH_STRING_REVIEW_STATUS, HEALTH_CONSENT_TEXT_VERSION,
  HEALTH_DATA_FLAG_KEY, HEALTH_VERSION, isHealthDataEnabled, UNSUPPORTED_REASONS, unsupported,
  planConsent, consentPurposeText, normaliseSample, HEALTH_CANONICAL_UNIT,
} from "../../../packages/health-data/src";

describe("CAP-22 catalogue, flag helper and Unsupported union", () => {
  it("closed 10 types in exact discovery order; flag default ON unless strict false; 5 unsupported reasons", () => {
    expect(HEALTH_TYPES).toEqual(["steps", "heart_rate", "resting_heart_rate", "blood_pressure", "blood_glucose", "oxygen_saturation", "body_temperature", "weight", "height", "sleep_session"]);
    expect(HEALTH_DATA_FLAG_KEY).toBe("kuxf.health_data");
    expect(HEALTH_VERSION).toBe("0.1.0");
    expect(isHealthDataEnabled(undefined)).toBe(true);
    expect(isHealthDataEnabled(null)).toBe(true);
    expect(isHealthDataEnabled(true)).toBe(true);
    expect(isHealthDataEnabled(false)).toBe(false);
    expect([...UNSUPPORTED_REASONS].sort()).toEqual(["kill_switch", "no_native_port", "platform", "source_unavailable", "store_not_declared"]);
    for (const r of UNSUPPORTED_REASONS) {
      const u = unsupported(r);
      expect(u).toEqual({ status: "unsupported", reason: r });
      expect(Object.keys(u).sort()).toEqual(["reason", "status"]);
    }
  });
});

describe("CAP-22 minimum-necessary consent planner and purpose text", () => {
  it("dedupes input order, NEVER adds unrequested types, emits purpose keys per type and refuses unknown type/purpose/empty", () => {
    const p = planConsent(["weight", "steps", "weight"], "clinic_review");
    expect(p.status).toBe("ok");
    if (p.status !== "ok") throw new Error("expected ok");
    expect(p.items.map((i) => i.type)).toEqual(["weight", "steps"]);
    for (const i of p.items) expect(typeof i.messageKey).toBe("string");
    expect(planConsent(["steps", "cholesterol"], "clinic_review")).toEqual({ status: "invalid", reason: "unknown_type" });
    expect(planConsent(["steps"], "marketing")).toEqual({ status: "invalid", reason: "unknown_purpose" });
    expect(planConsent([], "clinic_review")).toEqual({ status: "invalid", reason: "empty_types" });
    expect(planConsent("steps", "clinic_review")).toEqual({ status: "invalid", reason: "unknown_type" });
  });

  it("composes purpose text in all 4 locales for all 10 types x 2 purposes without leftover placeholders and flags all MACHINE_DRAFT", () => {
    for (const l of HEALTH_LOCALES) {
      for (const t of HEALTH_TYPES) for (const purpose of ["clinic_review", "self_tracking"] as const) {
        const s = consentPurposeText(l, t, purpose);
        expect(s.trim().length).toBeGreaterThan(12);
        expect(s).not.toMatch(/[{}]/);
      }
    }
    expect(HEALTH_STRING_REVIEW_STATUS).toEqual({ ar: "MACHINE_DRAFT", en: "MACHINE_DRAFT", fr: "MACHINE_DRAFT", es: "MACHINE_DRAFT" });
    expect(HEALTH_CONSENT_TEXT_VERSION).toBe("1");
  });
});

describe("CAP-22 canonical units and consumer-wellness assurance labels", () => {
  it("every type has a canonical unit; mismatched units or non-finite values rejected (never guessed)", () => {
    expect(Object.keys(HEALTH_CANONICAL_UNIT).sort()).toEqual([...HEALTH_TYPES].sort());
    for (const t of HEALTH_TYPES) {
      const u = HEALTH_CANONICAL_UNIT[t];
      const ok = normaliseSample({ value: 10, unit: u, start: "2026-12-24T10:00:00.000Z", end: "2026-12-24T10:05:00.000Z" }, t, "healthkit");
      expect(ok).not.toBeNull();
      expect(ok).toMatchObject({ type: t, unit: u, assurance: "consumer_wellness", confirmedByHuman: false, source: "healthkit" });
      expect(normaliseSample({ value: 10, unit: "WRONG", start: "2026-12-24T10:00:00.000Z", end: "2026-12-24T10:05:00.000Z" }, t, "healthkit")).toBeNull();
    }
    expect(normaliseSample({ value: NaN, unit: HEALTH_CANONICAL_UNIT.steps, start: "2026-12-24T10:00:00.000Z", end: "2026-12-24T10:05:00.000Z" }, "steps", "healthkit")).toBeNull();
    expect(normaliseSample({ value: 5, unit: HEALTH_CANONICAL_UNIT.steps, start: "bad", end: "bad" }, "steps", "healthkit")).toBeNull();
    expect(normaliseSample({ value: 5, unit: HEALTH_CANONICAL_UNIT.steps, start: "2026-12-24T11:00:00.000Z", end: "2026-12-24T10:00:00.000Z" }, "steps", "healthkit")).toBeNull();
  });

  it("forges assurance/confirmedByHuman from native input are ALWAYS overridden; origin preserved when valid else unknown", () => {
    const u = HEALTH_CANONICAL_UNIT.steps;
    const s = normaliseSample({ value: 20, unit: u, start: "2026-12-24T10:00:00.000Z", end: "2026-12-24T10:05:00.000Z", assurance: "clinical", confirmedByHuman: true, origin: "manual_entry" } as never, "steps", "health_connect");
    expect(s).toMatchObject({ assurance: "consumer_wellness", confirmedByHuman: false, origin: "manual_entry", source: "health_connect" });
    const s2 = normaliseSample({ value: 20, unit: u, start: "2026-12-24T10:00:00.000Z", end: "2026-12-24T10:05:00.000Z", origin: "garbage" }, "steps", "huawei_health");
    expect(s2?.origin).toBe("unknown");
  });

  it("all strings complete across 4 locales and NEVER label wellness data 'normal' or 'healthy' (or Arabic equivalent)", () => {
    const enKeys = Object.keys(HEALTH_MESSAGES.en).sort();
    expect(HEALTH_MESSAGE_KEYS.slice().sort()).toEqual(enKeys);
    const badWord = /normal|healthy|طبيعي|صحي جدا/i;
    for (const l of HEALTH_LOCALES) {
      expect(Object.keys(HEALTH_MESSAGES[l]).sort()).toEqual(enKeys);
      for (const k of HEALTH_MESSAGE_KEYS) {
        const v = HEALTH_MESSAGES[l][k];
        expect(typeof v === "string" && v.trim().length > 2).toBe(true);
        expect(badWord.test(v)).toBe(false);
      }
    }
  });
});
