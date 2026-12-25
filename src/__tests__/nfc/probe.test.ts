import { probeNfc, NFC_CAPABILITIES } from "../../../packages/nfc/src";
import { fakeNfc } from "./helpers";

describe("capabilities are explicit", () => { it("read only: no write, no emulation", () => { expect(NFC_CAPABILITIES).toEqual({ read: true, write: false, cardEmulation: false }); expect(Object.isFrozen(NFC_CAPABILITIES)).toBe(true); }); });

describe("NFC availability probe", () => {
  it("kill switch OFF wins and touches no port", async () => { const { config, calls } = fakeNfc("android", { isEnabled: false }); expect(await probeNfc(config)).toEqual({ status: "disabled" }); expect(calls.scan.length).toBe(0); });
  it("default ON when the flag value is missing", async () => { for (const v of [undefined, null, true]) expect((await probeNfc(fakeNfc("ios", { isEnabled: v }).config)).status).toBe("available"); });
  it("only ios and android are supported; web, harmonyos and unknown are unsupported", async () => {
    for (const p of ["web", "harmonyos", "unknown"] as const) expect(await probeNfc(fakeNfc(p).config)).toEqual({ status: "unsupported", reason: "PLATFORM" });
    for (const p of ["ios", "android"] as const) expect(await probeNfc(fakeNfc(p).config)).toEqual({ status: "available" });
  });
  it("missing or throwing platform port counts as unknown", async () => {
    const { config } = fakeNfc("ios");
    expect(await probeNfc({ ...config, ports: { ...config.ports, platform: undefined as never } })).toEqual({ status: "unsupported", reason: "PLATFORM" });
    expect(await probeNfc({ ...config, ports: { ...config.ports, platform: () => { throw new Error("x"); } } })).toEqual({ status: "unsupported", reason: "PLATFORM" });
  });
  it("missing native scan or availability port is unsupported, never assumed", async () => {
    expect(await probeNfc(fakeNfc("ios", { omitScan: true }).config)).toEqual({ status: "unsupported", reason: "NO_NATIVE_PORT" });
    expect(await probeNfc(fakeNfc("ios", { omitAvailability: true }).config)).toEqual({ status: "unsupported", reason: "NO_NATIVE_PORT" });
  });
  it("maps the native answer", async () => {
    expect(await probeNfc(fakeNfc("android", { availability: "off" }).config)).toEqual({ status: "unavailable", reason: "NFC_OFF" });
    expect(await probeNfc(fakeNfc("android", { availability: "no_hardware" }).config)).toEqual({ status: "unsupported", reason: "NO_HARDWARE" });
    expect(await probeNfc(fakeNfc("ios", { availability: "not_entitled" }).config)).toEqual({ status: "unsupported", reason: "NOT_ENTITLED" });
    expect(await probeNfc(fakeNfc("ios", { availability: undefined }).config)).toEqual({ status: "unavailable", reason: "UNKNOWN" });
    expect(await probeNfc(fakeNfc("ios", { availability: "throw" }).config)).toEqual({ status: "unavailable", reason: "UNKNOWN" });
    expect(await probeNfc(fakeNfc("ios", { availability: "garbage" as never }).config)).toEqual({ status: "unavailable", reason: "UNKNOWN" });
  });
});
