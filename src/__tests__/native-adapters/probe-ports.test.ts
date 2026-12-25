import { createWalletCapabilityProbePorts } from "../../../packages/native-adapters/src";
import { probeCapability } from "../../../packages/device-capabilities/src";
import type { CapabilityProbePorts } from "../../../packages/device-capabilities/src";

describe("WN-05 device-capabilities wallet probe ports", () => {
  it("wallet_apple probe reports available only after native canAdd ran and returned true", async () => {
    const yes = createWalletCapabilityProbePorts("ios", { canAddPasses: async () => true, containsPass: async () => false, presentAddPassSheet: async () => "cancelled" });
    const typed: CapabilityProbePorts = yes;
    expect(await probeCapability("wallet_apple", typed)).toMatchObject({ status: "available", available: true });

    const no = createWalletCapabilityProbePorts("ios", { canAddPasses: async () => false, containsPass: async () => false, presentAddPassSheet: async () => "cancelled" });
    expect((await probeCapability("wallet_apple", no)).status).toBe("unavailable");

    const missing = createWalletCapabilityProbePorts("ios", null);
    expect((await probeCapability("wallet_apple", missing)).available).toBe(false);

    const throws = createWalletCapabilityProbePorts("ios", { canAddPasses: async () => { throw new Error("native err"); }, containsPass: async () => false, presentAddPassSheet: async () => "cancelled" });
    expect((await probeCapability("wallet_apple", throws)).available).toBe(false);
  });

  it("wallet_google works for android; huawei and unknown platforms never report available in WN-05", async () => {
    const g = createWalletCapabilityProbePorts("android", { canAddPasses: async () => true, containsPass: async () => false, savePassToWallet: async () => "added" });
    expect(await probeCapability("wallet_google", g)).toMatchObject({ status: "available" });
    expect((await probeCapability("wallet_google", createWalletCapabilityProbePorts("android", null))).available).toBe(false);
    expect((await probeCapability("wallet_huawei", createWalletCapabilityProbePorts("huawei", null))).available).toBe(false);
    expect((await probeCapability("nfc_reader", createWalletCapabilityProbePorts("ios", null) as never)).available).toBe(false);
  });
});
