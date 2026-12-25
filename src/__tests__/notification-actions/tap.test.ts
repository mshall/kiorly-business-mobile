import { routeNotificationTap } from "../../../packages/notification-actions/src";
import { createResolveLinkSpy } from "../../../packages/notification-actions/src/testing";
import { makeDeepLinksFixture, baseInput } from "./helpers";
import { buildQuietPayload } from "../../../packages/notification-actions/src";

const TAP_SECRET = "TapPatientName_SECRET_555123";

describe("tap routing (unknown actions refused; no text copied from tap; deep-links resolve)", () => {
  it("open action routes via real deep-links resolve() to its in-app target and ignores tap title/body/PHI fields", () => {
    const { links, tapDeps, resolver } = makeDeepLinksFixture();
    const b = buildQuietPayload(baseInput(), links);
    if (b.status !== "ok") throw new Error("build failed");
    const rawLink = b.payload.link!;
    const tapData = { ...b.payload, title: "HACKED TITLE", body: `FREE_TEXT ${TAP_SECRET}`, patientName: TAP_SECRET, extraNote: "patient note text" };
    const r = routeNotificationTap({ data: tapData, actionId: "open" }, tapDeps);
    expect(r.status).toBe("route");
    if (r.status === "route") {
      const expected = resolver.resolve(rawLink);
      expect(r.target).toEqual(expected);
      expect(r.target.route).toContain("inbox");
    }
    expect(JSON.stringify(r)).not.toContain(TAP_SECRET);
    expect(JSON.stringify(r)).not.toContain("HACKED TITLE");
    expect(JSON.stringify(r)).not.toContain("FREE_TEXT");
  });

  it("returns resolveLink target untouched without constructing route strings from reference", () => {
    const markerTarget = { kind: "inbox", route: "/inbox/opaque-1", requiresSignIn: true, marker: "FROM_DEEP_LINKS" };
    const spy = createResolveLinkSpy(() => markerTarget);
    const r = routeNotificationTap({ data: { category: "general", link: "any-built-link-string", reference: "REF_NOT_IN_ROUTE_123" }, actionId: "open" }, { resolveLink: spy });
    expect(r.status).toBe("route");
    if (r.status === "route") {
      expect(r.target).toBe(markerTarget); // same object reference, untouched by our package
      expect(r.target.route).not.toContain("REF_NOT_IN_ROUTE_123");
    }
    expect(spy.calls).toEqual(["any-built-link-string"]);
  });

  it("default action (omitted actionId) behaves as open", () => {
    const { links, tapDeps } = makeDeepLinksFixture();
    const ok = buildQuietPayload({ ...baseInput(), categoryId: "general" }, links);
    if (ok.status !== "ok") throw new Error("expected ok");
    expect(routeNotificationTap({ data: ok.payload }, tapDeps).status).toBe("route");
  });

  it.each(["unknown_btn", "patient_999", "patient-1", "__proto__", "constructor", ""])("refuses unknown action %s with zero resolveLink calls", (actionId) => {
    const spy = createResolveLinkSpy(() => ({ kind: "x", route: "/x", requiresSignIn: false }));
    const r = routeNotificationTap({ data: { category: "reminder", link: "some-link", reference: "handle123456" }, actionId }, { resolveLink: spy });
    expect(r).toMatchObject({ status: "refused", reason: "unknown_action" });
    expect(spy.calls).toHaveLength(0);
  });

  it("refuses action not allowed for category (security acknowledge) even though action string is valid format", () => {
    const spy = createResolveLinkSpy(() => ({ kind: "x", route: "/x", requiresSignIn: false }));
    const r = routeNotificationTap({ data: { category: "security", link: "link", reference: "handle123456", ackKey: "ackkey123456" }, actionId: "acknowledge" }, { resolveLink: spy });
    expect(r).toMatchObject({ status: "refused", reason: "unknown_action" });
    expect(spy.calls).toHaveLength(0);
  });

  it("refuses unknown category or prototype category names via Map lookup", () => {
    for (const category of ["unknown", "__proto__", "constructor", 123]) {
      const r = routeNotificationTap({ data: { category, link: "l", reference: "handle123456" }, actionId: "open" }, { resolveLink: createResolveLinkSpy(() => null) });
      expect(r).toMatchObject({ status: "refused", reason: "unknown_category" });
    }
  });

  it("refuses open tap with missing/non-string link or throwing resolver without leaking error text", () => {
    expect(routeNotificationTap({ data: { category: "general", reference: "handle123456" }, actionId: "open" }, { resolveLink: createResolveLinkSpy(() => null) })).toMatchObject({ status: "refused", reason: "missing_link" });
    const throwing = createResolveLinkSpy(() => { throw new Error(`resolver error with ${TAP_SECRET}`); });
    const r = routeNotificationTap({ data: { category: "general", link: "link", reference: "handle123456" }, actionId: "open" }, { resolveLink: throwing });
    expect(r).toMatchObject({ status: "refused", reason: "route_resolution_failed" });
    expect(JSON.stringify(r)).not.toContain(TAP_SECRET);
  });

  it("acknowledge action returns frozen class B operation with stable key derived from ackKey, without calling resolveLink or network", () => {
    const { links, tapDeps } = makeDeepLinksFixture();
    const b = buildQuietPayload({ ...baseInput(), actionIds: ["open", "acknowledge"], ackKey: "ackkey123456" }, links);
    if (b.status !== "ok") throw new Error("expected ok");
    const spy = createResolveLinkSpy(() => null);
    const r = routeNotificationTap({ data: b.payload, actionId: "acknowledge" }, { ...tapDeps, resolveLink: spy });
    expect(r.status).toBe("ack");
    if (r.status === "ack") {
      expect(r.operation).toMatchObject({ kind: "notification.acknowledge", opClass: "B", actionId: "acknowledge", idempotencyKey: "ack:ackkey123456", category: "reminder" });
      expect(Object.isFrozen(r.operation)).toBe(true);
    }
    expect(spy.calls).toHaveLength(0);
  });

  it("acknowledge tap refuses invalid or missing ackKey and invalid reference before producing an operation", () => {
    const baseData = { category: "reminder", link: "l", reference: "handle123456", ackKey: "ackkey123456" };
    for (const badAck of [undefined, "short", "bad key!!"]) {
      const r = routeNotificationTap({ data: { ...baseData, ackKey: badAck }, actionId: "acknowledge" }, { resolveLink: createResolveLinkSpy(() => null) });
      expect(r.status).toBe("refused");
      expect(r).toMatchObject({ reason: "invalid_reference" });
    }
    for (const badRef of [undefined, "123", "ref with spaces", 123]) {
      const r = routeNotificationTap({ data: { ...baseData, reference: badRef }, actionId: "acknowledge" }, { resolveLink: createResolveLinkSpy(() => null) });
      expect(r).toMatchObject({ status: "refused", reason: "invalid_reference" });
    }
  });

  it("kill switch off refuses tap before resolving links", () => {
    const spy = createResolveLinkSpy(() => null);
    const r = routeNotificationTap({ data: { category: "general", link: "l", reference: "handle123456" }, actionId: "open" }, { resolveLink: spy }, { isEnabled: () => false });
    expect(r).toMatchObject({ status: "refused", reason: "disabled" });
    expect(spy.calls).toHaveLength(0);
  });
});
