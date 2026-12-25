import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createWalletHuaweiPorts, HUAWEI_WALLET_ADAPTER_STATUS } from "../../../packages/native-adapters/src/wallet-huawei";
import { createNfcHuaweiPorts, HUAWEI_NFC_ADAPTER_STATUS } from "../../../packages/native-adapters/src/nfc-huawei";
import { HUAWEI_SUPPORT_RESEARCH, HUAWEI_RESEARCH_DATE } from "../../../packages/native-adapters/src/huawei-research";
import { probeWallet, addPass } from "../../../packages/wallet/src";
import { createNfcReader } from "../../../packages/nfc/src";
import { probeCapability } from "../../../packages/device-capabilities/src";
import { createWalletCapabilityProbePorts, createNfcCapabilityProbePorts } from "../../../packages/native-adapters/src";
import type { WalletPorts } from "../../../packages/wallet/src";

describe("WN-07 explicit UNSUPPORTED Huawei wallet and NFC adapters", () => {
  it("wallet adapter reports UNSUPPORTED metadata and WalletPorts never available or added (in_app_code fallback preserved)", async () => {
    expect(HUAWEI_WALLET_ADAPTER_STATUS.status).toBe("UNSUPPORTED");
    const ports = createWalletHuaweiPorts();
    const typed: WalletPorts = ports;
    expect(typed.platform()).toBe("huawei");
    expect(ports.canAdd).toBeUndefined();
    expect(ports.contains).toBeUndefined();
    const cfg = {
      isEnabled: true,
      now: () => 1_900_000_000_000,
      ports: typed,
      issuer: { issue: async () => ({ provider: "huawei_wallet" as const, token: "tok" }) },
    };
    const probe = await probeWallet(cfg);
    expect(probe.status).toBe("unsupported");
    const draft = { kind: "appointment" as const, opaqueRef: "ref_0123456789abcdefghjk", startsAt: 1_900_000_100_000, expiresAt: 1_900_000_200_000 };
    const r = await addPass(cfg, draft);
    expect(r.status).toBe("unsupported");
    expect(r).toMatchObject({ fallback: "in_app_code" });
    expect(r.status).not.toBe("added");
    await expect(ports.add("huawei_wallet", { provider: "huawei_wallet", token: "tok" })).rejects.toThrow();
  });

  it("NFC adapter ports map to explicit unsupported with manual_entry fallback and never scan or read", async () => {
    expect(HUAWEI_NFC_ADAPTER_STATUS.status).toBe("UNSUPPORTED");
    const ports = createNfcHuaweiPorts();
    expect(Object.keys(ports)).toEqual(["platform"]);
    expect(ports.platform()).toBe("harmonyos");
    const r = await createNfcReader({ isEnabled: true, ports }).read({ purpose: "link" });
    expect(r).toMatchObject({ status: "unsupported", fallback: "manual_entry" });
    expect(r.status).not.toBe("read");
  });

  it("wallet_huawei and nfc_reader probe ports never report available on Huawei path", async () => {
    expect((await probeCapability("wallet_huawei", createWalletCapabilityProbePorts("huawei", null))).available).toBe(false);
    expect((await probeCapability("nfc_reader", createNfcCapabilityProbePorts("huawei", { getNfcState: async () => "ready" }))).available).toBe(false);
  });

  it("research note lists official sources with labels and readable vs unverified facts, non-empty and https official hosts only", () => {
    expect(HUAWEI_RESEARCH_DATE).toBe("2026-12-25");
    expect(HUAWEI_SUPPORT_RESEARCH.length).toBeGreaterThanOrEqual(5);
    for (const s of HUAWEI_SUPPORT_RESEARCH) {
      expect(s.url.startsWith("https://developer.huawei.com/") || s.url.startsWith("https://consumer.huawei.com/")).toBe(true);
      expect(["READABLE_MAIN_TEXT", "READABLE_TABLE", "MISMATCHED_PAGE", "SHELL_ONLY", "SNIPPET_ONLY"]).toContain(s.readStatus);
      expect(Array.isArray(s.readableFacts)).toBe(true);
      expect(Array.isArray(s.unverifiedFacts)).toBe(true);
      expect(s.readableFacts.length + s.unverifiedFacts.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(HUAWEI_SUPPORT_RESEARCH)).toMatch(/MISMATCHED_PAGE/);
    expect(JSON.stringify(HUAWEI_SUPPORT_RESEARCH)).toMatch(/UNVERIFIED/i);
  });

  it("no Google Mobile Services or GMS dependency in Huawei adapter source path", () => {
    const dir = join(__dirname, "../../../packages/native-adapters/src");
    const rx = /gms|com\.google\.android|googleapiavailability|play-services/i;
    for (const f of ["wallet-huawei.ts", "nfc-huawei.ts", "huawei-research.ts"]) {
      expect({ f, hit: rx.test(readFileSync(join(dir, f), "utf8")) }).toEqual({ f, hit: false });
    }
  });
});
