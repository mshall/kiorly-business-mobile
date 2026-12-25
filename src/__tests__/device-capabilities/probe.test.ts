import { probeCapability, probeCapabilities, CAPABILITY_NAMES } from "../../../packages/device-capabilities/src";
import { createProbeFake } from "../../../packages/device-capabilities/src/testing";

describe("capability probe (explicit UNKNOWN and absence-as-default)", () => {
  it("missing probe adapter returns status unknown, available false, adapter_missing (never guesses available or unavailable)", async () => {
    const r = await probeCapability("nfc_reader", {});
    expect(r).toMatchObject({ status: "unknown", available: false, reason: "adapter_missing" });
  });

  it("maps explicit availability only: true/'available' -> available; false/'unavailable'/'unsupported' -> unavailable", async () => {
    for (const v of [true, "available"] as const) {
      const r = await probeCapability("haptics", { haptics: createProbeFake(v) });
      expect(r).toMatchObject({ status: "available", available: true });
    }
    for (const v of [false, "unavailable", "unsupported"] as const) {
      const r = await probeCapability("haptics", { haptics: createProbeFake(v) });
      expect(r).toMatchObject({ status: "unavailable", available: false });
    }
  });

  it("unrecognized results (unknown string, null, object) return status unknown with available false", async () => {
    for (const v of ["unknown", "not_determined", null, {}, 1] as const) {
      const r = await probeCapability("secure_storage", { secure_storage: createProbeFake(v as never) });
      expect(r.status).toBe("unknown");
      expect(r.available).toBe(false);
    }
  });

  it("probe port throwing sync or async returns probe_failed unknown and never leaks port error message", async () => {
    const syncThrow = createProbeFake(() => { throw new Error("sensitive probe detail"); });
    const r1 = await probeCapability("camera", { camera: syncThrow });
    expect(r1).toMatchObject({ status: "unknown", available: false, reason: "probe_failed" });
    expect(JSON.stringify(r1)).not.toContain("sensitive probe detail");

    const asyncReject = createProbeFake(() => Promise.reject(new Error("sensitive async detail")));
    const r2 = await probeCapability("camera", { camera: asyncReject });
    expect(r2).toMatchObject({ status: "unknown", available: false, reason: "probe_failed" });
    expect(JSON.stringify(r2)).not.toContain("sensitive async detail");
  });

  it("kill switch off does not invoke probe port and returns unknown with available false", async () => {
    const fake = createProbeFake(true);
    const r = await probeCapability("biometrics", { biometrics: fake }, { isEnabled: () => false });
    expect(r).toMatchObject({ status: "unknown", available: false, reason: "disabled" });
    expect(fake.calls).toBe(0);
  });

  it("prototype keys and unknown capability names never read or invoke inherited properties", async () => {
    const ports = { camera: createProbeFake(true) };
    for (const bad of ["toString", "__proto__", "constructor", "hasOwnProperty"]) {
      const r = await probeCapability(bad as never, ports);
      expect(r).toMatchObject({ status: "unknown", available: false, reason: "unsupported_capability" });
    }
  });

  it("probeCapabilities preserves requested order and exposes closed 13-capability list including 3 wallet probes", async () => {
    const ports = { camera: createProbeFake(true), haptics: createProbeFake(false) };
    const list = await probeCapabilities(["haptics", "camera", "nfc_reader"], ports);
    expect(list.map((r) => r.capability)).toEqual(["haptics", "camera", "nfc_reader"]);
    expect(list.map((r) => r.status)).toEqual(["unavailable", "available", "unknown"]);
    expect(CAPABILITY_NAMES).toHaveLength(13);
    expect(CAPABILITY_NAMES.filter((n) => n.startsWith("wallet_")).sort()).toEqual(["wallet_apple", "wallet_google", "wallet_huawei"]);
    expect(CAPABILITY_NAMES.filter((n) => n.startsWith("nfc_"))).toEqual(["nfc_reader"]);
    for (const w of ["wallet_apple", "wallet_google", "wallet_huawei"] as const) {
      const r = await probeCapability(w, { [w]: async () => true });
      expect(r).toMatchObject({ capability: w, status: "available", available: true });
      const missing = await probeCapability(w, {});
      expect(missing).toMatchObject({ capability: w, status: "unknown", reason: "adapter_missing", available: false });
    }
  });
});
