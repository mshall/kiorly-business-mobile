import {
  WIDGET_KINDS,
  WIDGET_LOCALES,
  WIDGET_MESSAGE_KEYS,
  WIDGET_MESSAGES,
  WIDGET_STRING_REVIEW_STATUS,
  WIDGET_SURFACES,
  WIDGETS_FLAG_KEY,
  buildWidgetSnapshot,
  isWidgetsEnabled,
  widgetMessage,
  type WidgetPolicyOutcome,
} from "../../../packages/notification-actions/src";
import { makeDeepLinksFixture } from "./helpers";

const SENTINEL = "PHI-JaneDoe-Metformin500-MRN991122";
const REF = "handle123456";

function okSnapshot(out: WidgetPolicyOutcome) {
  if (out.status !== "ok") throw new Error(`expected ok, got ${JSON.stringify(out)}`);
  return out.snapshot;
}

describe("CAP-20 pure widgets policy (no PHI on lock screen or any widget surface)", () => {
  it("flag key and default-ON helper", () => {
    expect(WIDGETS_FLAG_KEY).toBe("kuxf.widgets");
    expect(isWidgetsEnabled(undefined)).toBe(true);
    expect(isWidgetsEnabled(null)).toBe(true);
    expect(isWidgetsEnabled(true)).toBe(true);
    expect(isWidgetsEnabled(false)).toBe(false);
  });

  it("allows only closed surfaces x closed kinds x 4 locales with static strings and frozen output", () => {
    for (const surface of WIDGET_SURFACES) {
      for (const kind of WIDGET_KINDS) {
        for (const locale of WIDGET_LOCALES) {
          const s = okSnapshot(buildWidgetSnapshot({ surface, kind, reference: REF, locale }));
          expect(s.v).toBe(1);
          expect(s.surface).toBe(surface);
          expect(s.kind).toBe(kind);
          expect(s.title.length).toBeGreaterThan(1);
          expect(s.body.length).toBeGreaterThan(5);
          expect(s.shortcutLabel).toBe(WIDGET_MESSAGES[locale]["widget.shortcut.open"]);
          expect(s.containsSensitiveData).toBe(false);
          expect(s.locale).toBe(locale);
          expect(s.reference).toBe(REF);
          expect(s.title).not.toContain(REF);
          expect(s.body).not.toContain(REF);
          expect("link" in s).toBe(false);
          expect(Object.isFrozen(s)).toBe(true);
        }
      }
    }
    expect(WIDGET_SURFACES).toEqual(["lock_screen", "home_screen", "app_shortcut", "app_intent"]);
    expect(WIDGET_KINDS).toEqual(["open_app", "general_update", "general_reminder"]);
  });

  it("refuses caller-supplied title/body/PHI keys without echoing key names or values", () => {
    const badInputs: unknown[] = [
      { surface: "lock_screen", kind: "open_app", reference: REF, title: SENTINEL },
      { surface: "lock_screen", kind: "open_app", reference: REF, body: SENTINEL },
      { surface: "lock_screen", kind: "open_app", reference: REF, patientName: SENTINEL },
      { surface: "lock_screen", kind: "open_app", reference: REF, value: SENTINEL },
      JSON.parse(`{"surface":"lock_screen","kind":"open_app","reference":"${REF}","__proto__":{"x":"${SENTINEL}"}}`),
    ];
    for (const input of badInputs) {
      const out = buildWidgetSnapshot(input as never);
      expect(out.status).toBe("refused");
      if (out.status !== "refused") throw new Error("expected refusal");
      expect(out.reason).toBe("unexpected_field");
      const ser = JSON.stringify(out);
      expect(ser).not.toContain("JaneDoe");
      expect(ser).not.toContain("Metformin");
      expect(ser).not.toContain("patientName");
      expect(widgetMessage("en", out.messageKey).length).toBeGreaterThan(5);
    }
    for (const nonObj of [null, undefined, "x", 42, []]) {
      expect(buildWidgetSnapshot(nonObj as never).status).toBe("refused");
    }
  });

  it("rejects unknown surfaces and kinds (never clinical values) and invalid locales", () => {
    for (const bad of ["watch_lock", "siri_screen", "", "__proto__"]) {
      const out = buildWidgetSnapshot({ surface: bad, kind: "open_app", reference: REF });
      expect(out).toMatchObject({ status: "refused", reason: "invalid_surface" });
    }
    for (const bad of ["blood_glucose", "medication_dose", "patient_count", "constructor", ""]) {
      const out = buildWidgetSnapshot({ surface: "lock_screen", kind: bad, reference: REF });
      expect(out).toMatchObject({ status: "refused", reason: "invalid_kind" });
    }
    expect(buildWidgetSnapshot({ surface: "lock_screen", kind: "open_app", reference: REF, locale: "de" as never })).toMatchObject({ status: "refused", reason: "invalid_locale" });
  });

  it("enforces opaque reference format", () => {
    for (const bad of ["short", "has space 12345", "user@example.com", "a:b:c:12345678", "PHI JaneDoe 12345", "", "a".repeat(65)]) {
      expect(buildWidgetSnapshot({ surface: "lock_screen", kind: "open_app", reference: bad })).toMatchObject({ status: "refused", reason: "invalid_reference" });
    }
  });

  it("builds optional link only through buildQuietPayload and real deep-links buildLink", () => {
    const { links, resolver } = makeDeepLinksFixture();
    const s = okSnapshot(buildWidgetSnapshot({ surface: "app_shortcut", kind: "open_app", reference: REF, target: { kind: "inbox", id: "item_123" } }, links));
    expect(s.link).toBe(resolver.build("inbox", { id: "item_123" }, { via: "scheme" }));
    expect(typeof s.link).toBe("string");

    const noLinks = buildWidgetSnapshot({ surface: "lock_screen", kind: "open_app", reference: REF, target: { kind: "inbox", id: "item_123" } });
    expect(noLinks).toMatchObject({ status: "refused", reason: "invalid_link" });
  });

  it("refuses non-opaque target ids/keys and extra target fields without leaking them", () => {
    const { links } = makeDeepLinksFixture();
    const badTargets = [
      { kind: "inbox", id: "patient name with spaces" },
      { kind: "inbox", id: "user@example.com" },
      { kind: "inbox", id: `a${SENTINEL} b` },
      { kind: "inbox", id: "a".repeat(65) },
      { kind: "inbox", id: "item_123", label: SENTINEL },
      { kind: "inbox", key: "key with space" },
      { kind: "bad kind!", id: "item_123" },
      { kind: "unknown_route_kind", id: "item_123" },
    ];
    for (const target of badTargets) {
      const out = buildWidgetSnapshot({ surface: "lock_screen", kind: "open_app", reference: REF, target: target as never }, links);
      expect(out).toMatchObject({ status: "refused", reason: "invalid_link" });
      expect(JSON.stringify(out)).not.toContain("JaneDoe");
      expect(JSON.stringify(out)).not.toContain("Metformin");
    }

    const throwingLinks = { ...links, buildLink: () => { throw new Error(`link fail ${SENTINEL}`); } };
    const thrown = buildWidgetSnapshot({ surface: "lock_screen", kind: "open_app", reference: REF, target: { kind: "inbox", id: "item_123" } }, throwingLinks);
    expect(thrown).toMatchObject({ status: "refused", reason: "invalid_link" });
    expect(JSON.stringify(thrown)).not.toContain("JaneDoe");
  });

  it("kill switch callback off or throwing returns disabled refusal (fail-closed) before link work", () => {
    const { links } = makeDeepLinksFixture();
    const buildLinkSpy = jest.fn(links.buildLink);
    const spiedLinks = { ...links, buildLink: buildLinkSpy };
    const input = { surface: "lock_screen", kind: "open_app", reference: REF, target: { kind: "inbox", id: "item_123" } };

    expect(buildWidgetSnapshot(input, spiedLinks, { isEnabled: () => false })).toMatchObject({ status: "refused", reason: "disabled", messageKey: "widget.error.disabled" });
    expect(buildLinkSpy).not.toHaveBeenCalled();

    expect(buildWidgetSnapshot(input, undefined, { isEnabled: () => { throw new Error("flag store error"); } })).toMatchObject({ status: "refused", reason: "disabled" });
    expect(buildLinkSpy).not.toHaveBeenCalled();
    expect(buildWidgetSnapshot({ surface: "lock_screen", kind: "open_app", reference: REF }, undefined, { isEnabled: () => true }).status).toBe("ok");

    const sequence = [true, false];
    const finalRefusal = buildWidgetSnapshot(input, links, { isEnabled: () => sequence.shift() ?? true });
    expect(finalRefusal).toMatchObject({ status: "refused", reason: "disabled" });
  });

  it("widget messages complete in ar/en/fr/es, no placeholders, Latin digits only, fallback to English", () => {
    expect(WIDGET_LOCALES).toEqual(["ar", "en", "fr", "es"]);
    expect(WIDGET_STRING_REVIEW_STATUS).toBe("MACHINE_DRAFT");
    expect(Object.keys(WIDGET_MESSAGES.en).sort()).toEqual([...WIDGET_MESSAGE_KEYS].sort());
    for (const locale of WIDGET_LOCALES) {
      for (const key of WIDGET_MESSAGE_KEYS) {
        const s = widgetMessage(locale, key);
        expect(s.length).toBeGreaterThan(2);
        expect(s).not.toContain("{");
        expect(s).not.toContain("}");
        expect(s).not.toMatch(/[٠-٩۰-۹]/);
      }
      expect(widgetMessage(locale, "widget.error.invalid_surface")).toBe(WIDGET_MESSAGES[locale]["widget.error.invalid_surface"]);
    }
    expect(widgetMessage("de" as never, "widget.open_app.title")).toBe(WIDGET_MESSAGES.en["widget.open_app.title"]);
  });
});
