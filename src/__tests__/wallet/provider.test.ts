import { providerFor, probeWallet, WALLET_PLATFORMS } from "../../../packages/wallet/src";
import { fakeConfig } from "./helpers";

describe("provider selection (one wallet per platform, never guessed)", () => {
  it("maps platform to provider", () => {
    expect(providerFor("ios")).toBe("apple_wallet");
    expect(providerFor("android")).toBe("google_wallet");
    expect(providerFor("huawei")).toBe("huawei_wallet");
    expect(providerFor("web")).toBeNull();
    expect(providerFor("unknown")).toBeNull();
    expect(providerFor("harmonyos" as never)).toBeNull();
    expect(WALLET_PLATFORMS).toEqual(["ios", "android", "huawei", "web", "unknown"]);
  });
});

describe("availability probe", () => {
  it("disabled kill switch wins and touches no port", async () => {
    const { config, calls } = fakeConfig("ios", { isEnabled: false });
    expect(await probeWallet(config)).toEqual({ status: "disabled" });
    expect(calls.canAdd).toEqual([]);
  });
  it("a missing flag value means ON (default ON)", async () => {
    for (const v of [undefined, null, true]) { const { config } = fakeConfig("ios", { isEnabled: v }); expect((await probeWallet(config)).status).toBe("available"); }
  });
  it("web and unknown platforms are unsupported, no port is asked", async () => {
    for (const p of ["web", "unknown"] as const) { const { config, calls } = fakeConfig(p); expect(await probeWallet(config)).toEqual({ status: "unsupported", reason: "PLATFORM" }); expect(calls.canAdd).toEqual([]); }
  });
  it("a missing platform port is treated as unknown, a throwing one too", async () => {
    const { config } = fakeConfig("ios"); const noPlat = { ...config, ports: { ...config.ports, platform: undefined as never } };
    expect(await probeWallet(noPlat)).toEqual({ status: "unsupported", reason: "PLATFORM" });
    const thrower = { ...config, ports: { ...config.ports, platform: () => { throw new Error("x"); } } };
    expect(await probeWallet(thrower)).toEqual({ status: "unsupported", reason: "PLATFORM" });
  });
  it("no issuer (server signing not provisioned) is unsupported, never faked", async () => {
    const { config, calls } = fakeConfig("android", { issuer: "none" });
    expect(await probeWallet(config)).toEqual({ status: "unsupported", reason: "NO_ISSUER" });
    expect(calls.canAdd).toEqual([]);
  });
  it("no canAdd port is unsupported (no native adapter), never assumed available", async () => {
    const { config } = fakeConfig("ios", { omitCanAdd: true });
    expect(await probeWallet(config)).toEqual({ status: "unsupported", reason: "NO_NATIVE_PORT" });
  });
  it("only an explicit true is available; false, undefined and a throw are not", async () => {
    expect(await probeWallet(fakeConfig("ios").config)).toEqual({ status: "available", provider: "apple_wallet" });
    expect(await probeWallet(fakeConfig("android").config)).toEqual({ status: "available", provider: "google_wallet" });
    expect(await probeWallet(fakeConfig("huawei").config)).toEqual({ status: "available", provider: "huawei_wallet" });
    expect(await probeWallet(fakeConfig("ios", { canAdd: false }).config)).toEqual({ status: "unavailable", provider: "apple_wallet", reason: "WALLET_NOT_READY" });
    expect(await probeWallet(fakeConfig("huawei", { canAdd: undefined }).config)).toEqual({ status: "unavailable", provider: "huawei_wallet", reason: "WALLET_NOT_READY" });
    expect(await probeWallet(fakeConfig("android", { canAdd: "throw" }).config)).toEqual({ status: "unavailable", provider: "google_wallet", reason: "WALLET_NOT_READY" });
  });
  it("asks the port about the provider of the platform only", async () => {
    const { config, calls } = fakeConfig("huawei"); await probeWallet(config); expect(calls.canAdd).toEqual(["huawei_wallet"]);
  });
});
