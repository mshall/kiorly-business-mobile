import { createHealthData } from "../../../packages/health-data/src";
import { createHealthPortFake, createConsentStoreFake, createHealthCacheFake, createClockFake } from "../../../packages/health-data/src/testing";

const FROM = "2026-12-24T00:00:00.000Z";
const TO = "2026-12-25T00:00:00.000Z";
const sample = (value: number, start = "2026-12-24T08:00:00.000Z", end = "2026-12-24T08:01:00.000Z") => ({ value, unit: "count", start, end });

function setup(over: Parameters<typeof createHealthPortFake>[1] = {}) {
  const port = createHealthPortFake("healthkit", over);
  const cache = createHealthCacheFake();
  const consent = createConsentStoreFake();
  const clock = createClockFake("2026-12-25T09:00:00.000Z");
  let killed = false;
  const hd = createHealthData({ ports: [port], killSwitch: () => killed, consent, cache, nowIso: clock.nowIso });
  return { hd, port, cache, consent, setKilled: (v: boolean) => { killed = v; }, clock };
}

describe("createHealthData connect (minimum necessary, kill switch and availability)", () => {
  it("connects for granted subset, records consent ONLY for granted types, filters port over-granting", async () => {
    const { hd, port, consent } = setup();
    // Port tries to grant MORE than requested (sleep_session was never requested!) and less for heart_rate.
    port.setGranted(["steps", "sleep_session"]);
    const r = await hd.connect(["steps", "heart_rate"], "clinic_review");
    expect(r).toMatchObject({ status: "partial", source: "healthkit" });
    expect(r).toMatchObject({ granted: ["steps"] });
    expect(port.spies.requestReadCalls).toEqual([["steps", "heart_rate"]]);
    expect(consent.entries.map((e) => e.type)).toEqual(["steps"]);
    expect(consent.entries[0]).toMatchObject({ purpose: "clinic_review", textVersion: "1", withdrawnAt: null });
  });

  it("ports empty -> no_native_port; unavailable port -> source_unavailable; invalid types rejected before native request", async () => {
    const empty = createHealthData({ ports: [], killSwitch: () => false, consent: createConsentStoreFake(), nowIso: () => "2026-12-25T09:00:00.000Z" });
    expect(await empty.connect(["steps"], "self_tracking")).toEqual({ status: "unsupported", reason: "no_native_port" });
    const s = setup({ availability: "unavailable" });
    expect(await s.hd.connect(["steps"], "self_tracking")).toEqual({ status: "unsupported", reason: "source_unavailable" });
    const r = await s.hd.connect(["not_a_health_type"], "self_tracking");
    expect(r).toMatchObject({ status: "invalid", reason: "unknown_type" });
    expect(s.port.spies.requestReadCalls).toHaveLength(0);
  });

  it("kill switch true blocks connect with exact unsupported kill_switch and purges cache while consent audit is KEPT", async () => {
    const { hd, port, cache, consent, setKilled } = setup({ samples: { steps: [sample(100)] } });
    await hd.connect(["steps"], "self_tracking");
    await hd.readSamples("steps", { from: FROM, to: TO });
    expect(cache.data.length).toBe(1);
    expect(consent.entries).toHaveLength(1);
    setKilled(true);
    expect(await hd.connect(["steps"], "self_tracking")).toEqual({ status: "unsupported", reason: "kill_switch" });
    expect(cache.data).toEqual([]);
    expect(consent.entries).toHaveLength(1); // consent audit record retained on kill switch
    expect(port.spies.requestReadCalls).toHaveLength(1); // no new native request while killed
  });
});

describe("createHealthData readSamples (iOS hidden denial, canonical filter, range, cache and failure honesty)", () => {
  it("returns samples with wellness labels and writes class-A cache; duplicate native samples deduped", async () => {
    const { hd, cache } = setup({ samples: { steps: [sample(1200), sample(1200), sample(1500, "2026-12-24T09:00:00.000Z", "2026-12-24T09:01:00.000Z")] } });
    const r = await hd.readSamples("steps", { from: FROM, to: TO });
    expect(r.status).toBe("samples");
    if (r.status !== "samples") throw new Error("expected samples");
    expect(r.items).toHaveLength(2);
    for (const s of r.items) { expect(s.assurance).toBe("consumer_wellness"); expect(s.confirmedByHuman).toBe(false); }
    expect(cache.data).toHaveLength(2);
  });

  it("empty native result -> exact no_data_or_not_permitted (never zero or normal text)", async () => {
    const { hd } = setup({ samples: { steps: [] } });
    const r = await hd.readSamples("steps", { from: FROM, to: TO });
    expect(r).toEqual({ status: "no_data_or_not_permitted" });
    expect(JSON.stringify(r).toLowerCase()).not.toContain("normal");
  });

  it("invalid samples or out-of-range start dropped -> limited when remaining valid, no_data when none valid; bad range and unknown type rejected", async () => {
    const { hd, port } = setup();
    port.setSamples("steps", [sample(100), { value: 99, unit: "WRONG_UNIT", start: "2026-12-24T08:00:00.000Z", end: "2026-12-24T08:01:00.000Z" }, sample(50, "2026-12-26T08:00:00.000Z")]);
    const r = await hd.readSamples("steps", { from: FROM, to: TO });
    expect(r.status).toBe("limited");
    if (r.status === "limited") expect(r.items.map((i) => i.value)).toEqual([100]);
    expect(await hd.readSamples("bad_type", { from: FROM, to: TO })).toEqual({ status: "invalid", reason: "unknown_type" });
    expect(await hd.readSamples("steps", { from: TO, to: FROM })).toEqual({ status: "invalid", reason: "bad_range" });
  });

  it("native read throw -> failed read_failed with no raw error text leaked; range [from, to) passed verbatim to port", async () => {
    const { hd, port } = setup({ throwOnRead: true, samples: { steps: [sample(100)] } });
    const r = await hd.readSamples("steps", { from: FROM, to: TO });
    expect(r).toEqual({ status: "failed", reason: "read_failed" });
    expect(JSON.stringify(r)).not.toContain("sensitive native");
    expect(port.spies.readCalls[0]).toEqual({ type: "steps", range: { from: FROM, to: TO } });
  });
});

describe("createHealthData disconnect and purgeIfDisabled", () => {
  it("disconnect withdraws app consent (audit kept) and purges cache WITHOUT calling native grant revoke or port reads", async () => {
    const { hd, port, cache, consent } = setup({ samples: { steps: [sample(500)] } });
    await hd.connect(["steps"], "self_tracking");
    await hd.readSamples("steps", { from: FROM, to: TO });
    expect(cache.data.length).toBe(1);
    const beforeReq = port.spies.requestReadCalls.length;
    const beforeRead = port.spies.readCalls.length;
    await hd.disconnect("steps");
    expect(cache.data).toEqual([]);
    expect(consent.entries).toHaveLength(1);
    expect(consent.entries[0]!.withdrawnAt).toBe("2026-12-25T09:00:00.000Z");
    expect(consent.calls.markWithdrawn).toBe(1);
    expect(port.spies.requestReadCalls.length).toBe(beforeReq);
    expect(port.spies.readCalls.length).toBe(beforeRead);
    await hd.disconnect("unknown_type" as never);
    expect(consent.calls.markWithdrawn).toBe(1);
  });

  it("purgeIfDisabled purges cache and returns true only when kill switch active; launch hook keeps consent records", async () => {
    const { hd, cache, consent, setKilled } = setup({ samples: { steps: [sample(77)] } });
    await hd.readSamples("steps", { from: FROM, to: TO });
    await hd.connect(["steps"], "self_tracking");
    expect(await hd.purgeIfDisabled()).toBe(false);
    setKilled(true);
    expect(await hd.purgeIfDisabled()).toBe(true);
    expect(cache.data).toEqual([]);
    expect(consent.entries.length).toBe(1);
    const onKilled = await hd.readSamples("steps", { from: FROM, to: TO });
    expect(onKilled).toEqual({ status: "unsupported", reason: "kill_switch" });
  });
});
