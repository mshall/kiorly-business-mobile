import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  buildQuietPayload, isOpaqueActionId, getCategoryDefinition, isNotificationCategoryId,
  DEFAULT_NOTIFICATION_CATEGORIES, NOTIFICATION_MESSAGES,
  NOTIFICATION_ACTIONS_FLAG_KEY, NOTIFICATION_ACTIONS_VERSION, isNotificationActionsEnabled,
} from "../../../packages/notification-actions/src";
import { createBuildLinkSpy } from "../../../packages/notification-actions/src/testing";
import { makeDeepLinksFixture, baseInput } from "./helpers";

const PHI_SENTINEL = "Jane_Doe_MRN_998877_DO_NOT_LEAK";

describe("category model and opaque action ids", () => {
  it("defines 3 closed categories with static keys and fixed channels; security disallows ack", () => {
    expect(DEFAULT_NOTIFICATION_CATEGORIES.map((c) => c.id).sort()).toEqual(["general", "reminder", "security"]);
    const sec = getCategoryDefinition("security")!;
    expect(sec.ackAllowed).toBe(false);
    expect(sec.allowedActionIds).toEqual(["open"]);
    expect(getCategoryDefinition("general")!.ackAllowed).toBe(true);
  });

  it("isNotificationCategoryId never matches prototype keys and rejects unknown categories", () => {
    for (const bad of ["__proto__", "constructor", "toString", "unknown_cat", ""]) expect(isNotificationCategoryId(bad)).toBe(false);
    expect(isNotificationCategoryId("reminder")).toBe(true);
    expect(getCategoryDefinition("__proto__")).toBeUndefined();
  });

  it("isOpaqueActionId accepts lowercase opaque tokens and rejects ids carrying hyphens/record refs", () => {
    expect(isOpaqueActionId("open")).toBe(true);
    expect(isOpaqueActionId("acknowledge")).toBe(true);
    for (const bad of ["patient-123", "open:123", "Open", "123", "__proto__", "a".repeat(25), ""]) expect(isOpaqueActionId(bad)).toBe(false);
  });
});

describe("quiet lock-screen payload (no PHI, no free text)", () => {
  it("produces payload with title/body strictly from static localized category strings, frozen and clean", () => {
    const { links } = makeDeepLinksFixture();
    const r = buildQuietPayload(baseInput(), links);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.payload.title).toBe(NOTIFICATION_MESSAGES.en["quiet.reminder.title"]);
    expect(r.payload.body).toBe(NOTIFICATION_MESSAGES.en["quiet.reminder.body"]);
    expect(r.payload.actions).toEqual([{ id: "open" }]);
    expect(r.payload.category).toBe("reminder");
    expect(Object.isFrozen(r.payload)).toBe(true);
    expect(Object.isFrozen(r.payload.actions)).toBe(true);
    expect("patientName" in r.payload).toBe(false);
    expect("mrn" in r.payload).toBe(false);
    expect(JSON.stringify(r)).not.toContain(PHI_SENTINEL);
  });

  it.each(["patientName", "patient_id", "mrn", "title", "body", "customText"])("refuses unexpected top-level field %s without echoing field or value", (field) => {
    const { links } = makeDeepLinksFixture();
    const r = buildQuietPayload({ ...baseInput(), [field]: PHI_SENTINEL }, links);
    expect(r).toMatchObject({ status: "refused", reason: "unexpected_payload_field" });
    expect("payload" in r).toBe(false);
    expect(JSON.stringify(r)).not.toContain(PHI_SENTINEL);
    expect(JSON.stringify(r)).not.toContain(field);
  });

  it("refuses extra target keys (for example raw url) and never builds string URLs itself", () => {
    const { links } = makeDeepLinksFixture();
    const r = buildQuietPayload({ ...baseInput(), target: { kind: "inbox", url: `https://${PHI_SENTINEL}` } as never }, links);
    expect(r).toMatchObject({ status: "refused", reason: "invalid_target" });
    expect(JSON.stringify(r)).not.toContain(PHI_SENTINEL);
  });

  it("refuses unknown category and invalid reference and invalid locale cleanly", () => {
    const { links } = makeDeepLinksFixture();
    expect(buildQuietPayload({ ...baseInput(), categoryId: "__proto__" }, links)).toMatchObject({ status: "refused", reason: "unknown_category" });
    expect(buildQuietPayload({ ...baseInput(), reference: "123" }, links)).toMatchObject({ status: "refused", reason: "invalid_reference" });
    expect(buildQuietPayload({ ...baseInput(), locale: "de" as never }, links)).toMatchObject({ status: "refused", reason: "invalid_locale" });
  });

  it("restricts actionIds to category allowed list and requires ackKey for acknowledge", () => {
    const { links } = makeDeepLinksFixture();
    expect(buildQuietPayload({ ...baseInput(), actionIds: ["unknown_btn"] }, links)).toMatchObject({ status: "refused", reason: "invalid_action_ids" });
    expect(buildQuietPayload({ ...baseInput(), actionIds: ["patient_123"] }, links)).toMatchObject({ status: "refused", reason: "invalid_action_ids" });
    expect(buildQuietPayload({ ...baseInput(), categoryId: "security", actionIds: ["acknowledge"] }, links)).toMatchObject({ status: "refused", reason: "invalid_action_ids" });
    expect(buildQuietPayload({ ...baseInput(), actionIds: ["open", "acknowledge"] }, links)).toMatchObject({ status: "refused", reason: "ack_key_required" });
    const ok = buildQuietPayload({ ...baseInput(), actionIds: ["open", "acknowledge"], ackKey: "ackkey123456" }, links);
    expect(ok.status).toBe("ok");
  });

  it("has NO placeholder interpolation markers in quiet strings (no slot for PHI injection)", () => {
    for (const key of Object.keys(NOTIFICATION_MESSAGES.en)) {
      if (key.startsWith("quiet.")) {
        const s = NOTIFICATION_MESSAGES.en[key as keyof typeof NOTIFICATION_MESSAGES.en];
        expect(s).not.toContain("{");
        expect(s).not.toContain("}");
      }
    }
  });

  it("kill switch off refuses with disabled and never calls buildLink", () => {
    const spy = createBuildLinkSpy(() => "unused");
    const r = buildQuietPayload(baseInput(), { buildLink: spy, buildOptions: { via: "scheme" } }, { isEnabled: () => false });
    expect(r).toMatchObject({ status: "refused", reason: "disabled" });
    expect(spy.calls).toHaveLength(0);
  });
});

describe("links built ONLY through deep-links build()", () => {
  it("payload.link is byte-identical to real deep-links resolver.build output", () => {
    const { resolver, buildLink } = makeDeepLinksFixture();
    const spy = createBuildLinkSpy((k, a, o) => buildLink(k, a, o));
    const r = buildQuietPayload(baseInput(), { buildLink: spy, buildOptions: { via: "scheme" } });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.payload.link).toBe(resolver.build("inbox", { id: "item_123" }, { via: "scheme" }));
    expect(spy.calls).toHaveLength(1);
    expect(spy.calls[0]).toMatchObject({ kind: "inbox", arg: { id: "item_123" } });
  });

  it("passes build() return value verbatim without formatting or validation of our own", () => {
    const marker = "VERBATIM_BUILDER_SENTINEL_123";
    const spy = createBuildLinkSpy(() => marker);
    const r = buildQuietPayload(baseInput(), { buildLink: spy, buildOptions: { via: "scheme" } });
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.payload.link).toBe(marker);
  });

  it("when deep-links build() returns null (bad id or unknown kind or disallowed via) package refuses and never string-builds a fallback", () => {
    const { links } = makeDeepLinksFixture();
    const badId = buildQuietPayload({ ...baseInput(), target: { kind: "inbox", id: "bad id?x=1" } }, links);
    expect(badId).toMatchObject({ status: "refused", reason: "invalid_link" });
    expect("payload" in badId).toBe(false);
    expect(buildQuietPayload({ ...baseInput(), target: { kind: "unknown_kind", id: "abc123" } }, links)).toMatchObject({ status: "refused", reason: "invalid_link" });
    expect(buildQuietPayload(baseInput(), { buildLink: links.buildLink, buildOptions: { via: "web" } })).toMatchObject({ status: "refused", reason: "invalid_link" });
  });

  it("missing buildLink port with target present refuses link_builder_missing (never string fallback)", () => {
    const r = buildQuietPayload(baseInput(), undefined);
    expect(r).toMatchObject({ status: "refused", reason: "link_builder_missing" });
  });

  it("core source contains no URL literals, schemes, new URL or path-splitting logic", () => {
    const root = join(__dirname, "../../../packages/notification-actions/src");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith(".ts") ? [join(d, f)] : []));
    for (const f of walk(root)) {
      const code = readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect({ f, urlish: /https?:|:\/\//.test(code) }).toEqual({ f, urlish: false });
      expect({ f, urlParse: /new URL\(/.test(code) }).toEqual({ f, urlParse: false });
    }
  });
});

describe("flag constants", () => {
  it("kill switch key is kuxf.notification_actions and default ON unless strict false", () => {
    expect(NOTIFICATION_ACTIONS_FLAG_KEY).toBe("kuxf.notification_actions");
    expect(NOTIFICATION_ACTIONS_VERSION).toBe("0.1.0");
    expect(isNotificationActionsEnabled(undefined)).toBe(true);
    expect(isNotificationActionsEnabled(false)).toBe(false);
  });
});
