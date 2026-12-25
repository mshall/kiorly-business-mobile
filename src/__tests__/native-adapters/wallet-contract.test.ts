import { createWalletIosPorts } from "../../../packages/native-adapters/src/wallet-ios";
import { createWalletAndroidPorts } from "../../../packages/native-adapters/src/wallet-android";
import { NATIVE_ADAPTERS_VERSION } from "../../../packages/native-adapters/src";
import type { WalletIosNativeBridge } from "../../../packages/native-adapters/src/wallet-ios";
import type { WalletAndroidNativeBridge } from "../../../packages/native-adapters/src/wallet-android";
import { addPass, probeWallet, messageForResult, WALLET_MESSAGES } from "../../../packages/wallet/src";
import type { WalletPorts, WalletConfig, PassDraft } from "../../../packages/wallet/src";

const NOW = 1_900_000_000_000;
const REF = "ref_0123456789abcdefghjk";
const draft = (): PassDraft => ({ kind: "appointment", opaqueRef: REF, startsAt: NOW + 60_000, expiresAt: NOW + 3_600_000 });

const iosCfg = (ports: WalletPorts, issuer = true): WalletConfig => ({
  isEnabled: true,
  now: () => NOW,
  ports,
  ...(issuer ? { issuer: { issue: async (_d, p) => ({ provider: p, token: "signed-opaque-token-xyz" }) } } : {}),
});

function iosBridgeOver(over: Partial<WalletIosNativeBridge> = {}): WalletIosNativeBridge & { sheetCalls: string[] } {
  const sheetCalls: string[] = [];
  return {
    canAddPasses: async () => true,
    containsPass: async () => false,
    presentAddPassSheet: async (tok) => { sheetCalls.push(tok); return "added" as const; },
    ...over,
    sheetCalls,
  };
}

describe("WN-05 iOS wallet ports contract over PassKit-like bridge", () => {
  it("compile-time compatible with wallet WalletPorts; exports version 0.1.0", () => {
    const p: WalletPorts = createWalletIosPorts(null);
    expect(p.platform()).toBe("ios");
    expect(NATIVE_ADAPTERS_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("null or malformed bridge: probe unsupported NO_NATIVE_PORT, addPass unsupported with in_app_code, never added, UI never says added", async () => {
    for (const b of [null, undefined, {} as unknown as WalletIosNativeBridge]) {
      const ports = createWalletIosPorts(b);
      expect(ports.canAdd).toBeUndefined();
      const probe = await probeWallet(iosCfg(ports));
      expect(probe).toEqual({ status: "unsupported", reason: "NO_NATIVE_PORT" });
      const r = await addPass(iosCfg(ports), draft());
      expect(r.status).not.toBe("added");
      expect(r).toMatchObject({ status: "unsupported", fallback: "in_app_code" });
      expect(messageForResult(r, "en")).toBe(WALLET_MESSAGES.en["wallet.unsupported"]);
      await expect(ports.add("apple_wallet", { provider: "apple_wallet", token: "tok" })).rejects.toThrow();
    }
  });

  it("canAdd false, throw or non-boolean value never produces available or added and never opens OS sheet", async () => {
    for (const canAddImpl of [
      async () => false,
      async () => { throw new Error("bridge boom"); },
      async () => undefined as unknown as boolean,
      async () => "yes" as unknown as boolean,
    ]) {
      const bridge = iosBridgeOver({ canAddPasses: canAddImpl });
      const ports = createWalletIosPorts(bridge);
      const probe = await probeWallet(iosCfg(ports));
      expect(probe.status).toBe("unavailable");
      const r = await addPass(iosCfg(ports), draft());
      expect(r.status).toBe("unavailable");
      expect(r.status).not.toBe("added");
      expect(bridge.sheetCalls).toHaveLength(0);
    }
  });

  it("OS sheet throw, native non-outcome value or mismatched token/provider never yields added and never leaks native message", async () => {
    const throwing = iosBridgeOver({ presentAddPassSheet: async () => { throw new Error("native secret leak " + REF); } });
    const r1 = await addPass(iosCfg(createWalletIosPorts(throwing)), draft());
    expect(r1.status).toBe("failed");
    expect(JSON.stringify(r1)).not.toContain("native secret leak");

    for (const weird of ["success", "ok", "", undefined, null, 1, true] as unknown[]) {
      const b = iosBridgeOver({ presentAddPassSheet: async () => weird as never });
      const r = await addPass(iosCfg(createWalletIosPorts(b)), draft());
      expect(r.status).toBe("failed");
      expect(r.status).not.toBe("added");
      expect(messageForResult(r, "en")).toBe(WALLET_MESSAGES.en["wallet.failed"]);
    }
    const b = createWalletIosPorts(iosBridgeOver());
    await expect(b.add("google_wallet", { provider: "google_wallet", token: "tok" })).rejects.toThrow();
    await expect(b.add("apple_wallet", { provider: "apple_wallet", token: "" })).rejects.toThrow();
  });

  it("native cancelled -> cancelled without fallback; native added ONLY after OS method ran -> added once", async () => {
    let cancelledCalls = 0;
    const c = iosBridgeOver({ presentAddPassSheet: async () => { cancelledCalls += 1; return "cancelled"; } });
    expect(await addPass(iosCfg(createWalletIosPorts(c)), draft())).toEqual({ status: "cancelled", provider: "apple_wallet" });
    expect(cancelledCalls).toBe(1);

    const tokens: string[] = [];
    const b = iosBridgeOver({ presentAddPassSheet: async (t) => { tokens.push(t); return "added"; } });
    const ports = createWalletIosPorts(b);
    expect((await probeWallet(iosCfg(ports))).status).toBe("available");
    expect(await addPass(iosCfg(ports), draft())).toEqual({ status: "added", provider: "apple_wallet" });
    expect(tokens).toEqual(["signed-opaque-token-xyz"]);
  });

  it("contains maps true/false strictly and unknown to undefined (never blocks on ambiguous answer)", async () => {
    const yes = createWalletIosPorts(iosBridgeOver({ containsPass: async () => true }));
    expect(await addPass(iosCfg(yes), draft())).toMatchObject({ status: "already_added" });
    const unknown = createWalletIosPorts(iosBridgeOver({ containsPass: async () => undefined as unknown as boolean }));
    expect(await addPass(iosCfg(unknown), draft())).toMatchObject({ status: "added" });
  });
});

describe("WN-05 Android wallet ports contract over Google Wallet-like bridge", () => {
  function androidBridge(over: Partial<WalletAndroidNativeBridge> = {}) {
    const saveCalls: string[] = [];
    return {
      bridge: {
        canAddPasses: async () => true,
        containsPass: async () => false,
        savePassToWallet: async (tok: string) => { saveCalls.push(tok); return "added" as const; },
        ...over,
      } as WalletAndroidNativeBridge,
      saveCalls,
    };
  }

  it("missing bridge -> unsupported NO_NATIVE_PORT; present bridge -> save method only path and cross-provider add refused", async () => {
    const ports = createWalletAndroidPorts(null);
    expect(ports.platform()).toBe("android");
    expect(await addPass(iosCfg(ports), draft())).toMatchObject({ status: "unsupported", fallback: "in_app_code" });

    const { bridge, saveCalls } = androidBridge();
    const p = createWalletAndroidPorts(bridge);
    const cfg = iosCfg(p);
    expect(await addPass(cfg, draft())).toEqual({ status: "added", provider: "google_wallet" });
    expect(saveCalls).toEqual(["signed-opaque-token-xyz"]);
    await expect(p.add("apple_wallet", { provider: "apple_wallet", token: "tok" })).rejects.toThrow();
  });
});
