import { toLiveSurfaceContent, isValidLiveSurfaceContent, utf8ByteLength, createLiveSurfaceController, MAX_LIVE_SURFACE_BYTES, type QueueView } from "../../../packages/queue/src";
import { createSurfacePortFake } from "../../../packages/queue/src/testing";

const view = (state: QueueView["state"] = "WAITING", position: number | null = 2): QueueView => ({
  ticketLabel: "D-001", state, position, estimatedWaitMinutes: 10, station: "SecretStationRoom9", asOf: "2026-12-25T05:00:00.000Z", freshness: "live",
});

describe("LiveSurfaceContent closed shape and UTF-8 4KB bound", () => {
  it("toLiveSurfaceContent has EXACTLY ticketLabel, position, state (no station, estimate, asOf or freshness)", () => {
    const c = toLiveSurfaceContent(view());
    expect(Object.keys(c).sort()).toEqual(["position", "state", "ticketLabel"]);
    expect(JSON.stringify(c)).not.toContain("SecretStation");
    expect(JSON.stringify(c)).not.toContain("estimatedWaitMinutes");
    const done = toLiveSurfaceContent(view("DONE", null));
    expect(done.position).toBeNull();
  });

  it("utf8ByteLength computes real UTF-8 byte lengths (ASCII 1, Arabic 2, emoji 4 bytes)", () => {
    expect(utf8ByteLength("a")).toBe(1);
    expect(utf8ByteLength("أ")).toBe(2);
    expect(utf8ByteLength("😀")).toBe(4);
    expect(utf8ByteLength("أ".repeat(1500))).toBe(3000);
  });

  it("rejects content with extra keys or non-WAITING non-null position before any port call", async () => {
    const fake = createSurfacePortFake("available");
    const ctrl = createLiveSurfaceController(fake);
    const extra = { ...toLiveSurfaceContent(view()), station: "X" } as unknown as Parameters<typeof ctrl.start>[0];
    const r1 = await ctrl.start(extra);
    expect(r1).toMatchObject({ status: "refused", reason: "invalid_content" });
    const nonWaitPos = { ticketLabel: "D-001", position: 4, state: "CALLED" } as const;
    expect(isValidLiveSurfaceContent(nonWaitPos)).toBe(false);
    const r2 = await ctrl.start(nonWaitPos);
    expect(r2.status).toBe("refused");
    expect(fake.startCalls).toBe(0);
  });

  it("enforces 4KB BYTE bound using UTF-8 bytes (multibyte label under 4096 chars but over 4096 bytes refused payload_too_large)", async () => {
    const fake = createSurfacePortFake("available");
    const ctrl = createLiveSurfaceController(fake);
    const big = { ticketLabel: "أ".repeat(2100), position: 1, state: "WAITING" } as const; // 2100 chars x 2 UTF-8 bytes = 4200 bytes > 4096 bound
    const r = await ctrl.start(big);
    expect(r).toMatchObject({ status: "refused", reason: "payload_too_large" });
    expect(fake.startCalls).toBe(0);
    expect(MAX_LIVE_SURFACE_BYTES).toBe(4096);
  });
});

describe("LiveSurfaceController lifecycle, availability and kill switch", () => {
  it("missing port returns Unsupported no_native_port without calling anything", async () => {
    const ctrl = createLiveSurfaceController(null);
    expect(await ctrl.start(toLiveSurfaceContent(view()))).toMatchObject({ status: "unsupported", reason: "no_native_port" });
  });

  it("availability disabled_by_user or unsupported returns platform Unsupported without starting surface", async () => {
    for (const avail of ["disabled_by_user", "unsupported"] as const) {
      const fake = createSurfacePortFake(avail);
      const ctrl = createLiveSurfaceController(fake);
      const r = await ctrl.start(toLiveSurfaceContent(view()));
      expect(r).toMatchObject({ status: "unsupported", reason: "platform", detail: avail });
      expect(fake.startCalls).toBe(0);
    }
  });

  it("availability throw returns clean failed without raw error text", async () => {
    const fake = createSurfacePortFake("available");
    fake.failNext("availability", new Error("native sensitive detail"));
    const ctrl = createLiveSurfaceController(fake);
    const r = await ctrl.start(toLiveSurfaceContent(view()));
    expect(r).toMatchObject({ status: "failed", reason: "native_failed" });
    expect(JSON.stringify(r)).not.toContain("sensitive detail");
  });

  it("start -> update -> end state machine enforced (not_started, already_active, idempotent end)", async () => {
    const fake = createSurfacePortFake("available");
    const ctrl = createLiveSurfaceController(fake);
    expect(ctrl.isActive()).toBe(false);
    expect((await ctrl.update(toLiveSurfaceContent(view()))).reason).toBe("not_started");
    expect(fake.updateCalls).toBe(0);
    expect((await ctrl.start(toLiveSurfaceContent(view()))).status).toBe("ok");
    expect(ctrl.isActive()).toBe(true);
    expect((await ctrl.start(toLiveSurfaceContent(view()))).reason).toBe("already_active");
    expect(fake.startCalls).toBe(1);
    expect((await ctrl.update(toLiveSurfaceContent(view("WAITING", 1)))).status).toBe("ok");
    expect(fake.updateCalls).toBe(1);
    expect(Object.keys(fake.payloads[0]!).sort()).toEqual(["position", "state", "ticketLabel"]);
    expect((await ctrl.end()).status).toBe("ok");
    expect(ctrl.isActive()).toBe(false);
    expect(fake.endCalls).toBe(1);
    expect((await ctrl.end()).status).toBe("ok");
    expect(fake.endCalls).toBe(1); // idempotent end
  });

  it("kill switch blocks start/update without calling native surface", async () => {
    const fake = createSurfacePortFake("available");
    let off = false;
    const ctrl = createLiveSurfaceController(fake, { isEnabled: () => !off });
    await ctrl.start(toLiveSurfaceContent(view()));
    off = true;
    expect(await ctrl.update(toLiveSurfaceContent(view()))).toMatchObject({ status: "unsupported", reason: "kill_switch" });
    expect(fake.updateCalls).toBe(0);
    const ctrlOff = createLiveSurfaceController(fake, { isEnabled: () => false });
    expect(await ctrlOff.start(toLiveSurfaceContent(view()))).toMatchObject({ status: "unsupported", reason: "kill_switch" });
    expect(fake.startCalls).toBe(1); // unchanged from earlier start
  });

  it("native start/update/end throws map to failed native_failed and failed end keeps active true honestly", async () => {
    const fake = createSurfacePortFake("available");
    const ctrl = createLiveSurfaceController(fake);
    await ctrl.start(toLiveSurfaceContent(view()));
    fake.failNext("update", new Error("native fail"));
    expect(await ctrl.update(toLiveSurfaceContent(view()))).toMatchObject({ status: "failed", reason: "native_failed" });
    fake.failNext("end", new Error("end fail"));
    expect(await ctrl.end()).toMatchObject({ status: "failed", reason: "native_failed" });
    expect(ctrl.isActive()).toBe(true); // end failed -> surface may still be active
  });
});
