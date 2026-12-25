import { addPass } from "../../../packages/wallet/src";
import { fakeConfig, appt, queue, REF } from "./helpers";

describe("add to wallet flow", () => {
  it("happy path: validate, probe, check existing, issue, add; the provider comes from the platform", async () => {
    const { config, calls } = fakeConfig("ios");
    const r = await addPass(config, appt());
    expect(r).toEqual({ status: "added", provider: "apple_wallet" });
    expect(calls.issue.map(([, p]) => p)).toEqual(["apple_wallet"]);
    expect(calls.add).toEqual([["apple_wallet", { provider: "apple_wallet", token: "signed-opaque-token" }]]);
    expect(calls.contains).toEqual([["apple_wallet", REF]]);
  });
  it("kill switch OFF: nothing runs, in-app code fallback is offered", async () => {
    const { config, calls } = fakeConfig("ios", { isEnabled: false });
    expect(await addPass(config, appt())).toEqual({ status: "disabled", fallback: "in_app_code" });
    expect(calls.issue.length + calls.add.length + calls.canAdd.length + calls.contains.length).toBe(0);
  });
  it("invalid payload never reaches a port", async () => {
    const { config, calls } = fakeConfig("ios");
    const r = await addPass(config, appt({ patientName: "Jane Doe" }));
    expect(r).toEqual({ status: "invalid", reason: "UNKNOWN_FIELD" });
    expect(calls.issue.length + calls.add.length + calls.canAdd.length).toBe(0);
  });
  it("invalid wins over unsupported platform (bad data is reported first)", async () => {
    const { config } = fakeConfig("web");
    expect((await addPass(config, appt({ opaqueRef: "x" }))).status).toBe("invalid");
  });
  it("unsupported and unavailable carry the in-app fallback and never call issue or add", async () => {
    for (const [cfg, expected] of [
      [fakeConfig("web"), { status: "unsupported", reason: "PLATFORM", fallback: "in_app_code" }],
      [fakeConfig("android", { issuer: "none" }), { status: "unsupported", reason: "NO_ISSUER", fallback: "in_app_code" }],
      [fakeConfig("ios", { omitCanAdd: true }), { status: "unsupported", reason: "NO_NATIVE_PORT", fallback: "in_app_code" }],
      [fakeConfig("ios", { canAdd: false }), { status: "unavailable", provider: "apple_wallet", reason: "WALLET_NOT_READY", fallback: "in_app_code" }],
    ] as const) {
      expect(await addPass(cfg.config, queue())).toEqual(expected);
      expect(cfg.calls.issue.length + cfg.calls.add.length).toBe(0);
    }
  });
  it("already in the wallet: no second issue", async () => {
    const { config, calls } = fakeConfig("android", { contains: true });
    expect(await addPass(config, appt())).toEqual({ status: "already_added", provider: "google_wallet" });
    expect(calls.issue.length + calls.add.length).toBe(0);
  });
  it("contains port is optional; unknown (undefined) continues to issue", async () => {
    const a = fakeConfig("ios", { omitContains: true }); expect((await addPass(a.config, appt())).status).toBe("added");
    const b = fakeConfig("ios", { contains: undefined }); expect((await addPass(b.config, appt())).status).toBe("added");
  });
  it("user cancel is a normal outcome, no fallback nag", async () => {
    const { config } = fakeConfig("ios", { add: "cancelled" });
    expect(await addPass(config, appt())).toEqual({ status: "cancelled", provider: "apple_wallet" });
  });
  it("issuer throw, bad provider, empty token: failed with a code and the fallback; add is never called", async () => {
    for (const [mode, reason] of [["throw", "ISSUER_FAILED"], ["bad_provider", "BAD_SIGNED_PASS"], ["empty", "BAD_SIGNED_PASS"]] as const) {
      const { config, calls } = fakeConfig("ios", { issuer: mode });
      expect(await addPass(config, appt())).toEqual({ status: "failed", provider: "apple_wallet", reason, fallback: "in_app_code" });
      expect(calls.add.length).toBe(0);
    }
  });
  it("native add throw is a failed result with a code only", async () => {
    const { config } = fakeConfig("ios", { add: "throw" });
    expect(await addPass(config, appt())).toEqual({ status: "failed", provider: "apple_wallet", reason: "PORT_FAILED", fallback: "in_app_code" });
  });
  it("a second add for the same reference while one is running is refused as BUSY, then allowed again", async () => {
    let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
    const { config } = fakeConfig("ios"); const slow = { ...config, ports: { ...config.ports, add: async () => { await gate; return "added" as const; } } };
    const first = addPass(slow, appt());
    await new Promise((r) => setImmediate(r));
    expect(await addPass(slow, appt())).toEqual({ status: "failed", provider: "apple_wallet", reason: "BUSY", fallback: "in_app_code" });
    release(); expect((await first).status).toBe("added");
    expect((await addPass(slow, appt())).status).toBe("added");
  });
  it("a different reference is not blocked by an in-flight one", async () => {
    let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
    const { config } = fakeConfig("ios"); let n = 0; const slow = { ...config, ports: { ...config.ports, add: async () => { if (n++ === 0) await gate; return "added" as const; } } };
    const first = addPass(slow, appt());
    await new Promise((r) => setImmediate(r));
    expect((await addPass(slow, appt({ opaqueRef: "other_0123456789abcdefgh" }))).status).toBe("added");
    release(); await first;
  });
  it("the busy lock is released after a failure too", async () => {
    const { config } = fakeConfig("ios", { add: "throw" });
    expect((await addPass(config, appt())).reason).toBe("PORT_FAILED");
    expect((await addPass(config, appt())).reason).toBe("PORT_FAILED");
  });
});

describe("privacy of events, results and errors", () => {
  it("events carry status, provider and reason only; never the reference, token or any error text", async () => {
    for (const over of [{}, { add: "throw" as const }, { issuer: "throw" as const }, { canAdd: "throw" as const }, { contains: true }, { add: "cancelled" as const }]) {
      const { config, calls } = fakeConfig("ios", over);
      const r = await addPass(config, appt());
      const text = JSON.stringify([r, calls.events]);
      expect(text).not.toContain(REF); expect(text).not.toContain("signed-opaque-token"); expect(text).not.toContain("native failure"); expect(text).not.toContain("server said");
      expect(calls.events.length).toBe(1);
      expect(Object.keys(calls.events[0]!).sort().every((k) => ["provider", "reason", "status", "type"].includes(k))).toBe(true);
      expect(calls.events[0]!.type).toBe("wallet.add");
    }
  });
  it("a throwing event sink never changes the result", async () => {
    const { config } = fakeConfig("ios"); const bad = { ...config, onEvent: () => { throw new Error("sink"); } };
    expect((await addPass(bad, appt())).status).toBe("added");
  });
  it("works without an event sink", async () => {
    const { config } = fakeConfig("ios"); const { onEvent: _o, ...rest } = config;
    expect((await addPass(rest, appt())).status).toBe("added");
  });
  it("disabled and invalid outcomes also emit one event", async () => {
    const a = fakeConfig("ios", { isEnabled: false }); await addPass(a.config, appt()); expect(a.calls.events).toEqual([{ type: "wallet.add", status: "disabled" }]);
    const b = fakeConfig("ios"); await addPass(b.config, appt({ x: 1 })); expect(b.calls.events).toEqual([{ type: "wallet.add", status: "invalid", reason: "UNKNOWN_FIELD" }]);
  });
});
