import { lookupWalletCapability, createDefaultCapabilityMatrix, shouldShowWalletEntry, WALLET_TEMPLATE_IDS } from "../../../packages/wallet/src";

describe("WN-04 capability matrix (platform x template x region, default UNSUPPORTED)", () => {
  it("iOS and Android cells start PLANNED for all 9 templates; Huawei and harmonyos UNVERIFIED; web and unknown UNSUPPORTED", () => {
    for (const t of WALLET_TEMPLATE_IDS) {
      expect(lookupWalletCapability("ios", t, "EG").status).toBe("PLANNED");
      expect(lookupWalletCapability("android", t, "EG").status).toBe("PLANNED");
      expect(lookupWalletCapability("huawei", t, "EG").status).toBe("UNVERIFIED");
      expect(lookupWalletCapability("harmonyos", t, "EG").status).toBe("UNVERIFIED");
      expect(lookupWalletCapability("web", t, "EG").status).toBe("UNSUPPORTED");
      expect(lookupWalletCapability("unknown", t, "EG").status).toBe("UNSUPPORTED");
    }
  });

  it("region lookup: EG/SA/AE regionStatus UNVERIFIED on mobile, never promotes a cell above PLANNED/UNVERIFIED", () => {
    for (const r of ["EG", "SA", "AE", "eg", "GB"]) {
      const c = lookupWalletCapability("ios", "appointment", r);
      expect(c.region).toBe(r.toUpperCase());
      expect(c.regionStatus).toBe("UNVERIFIED");
      expect(c.status).toBe("PLANNED");
    }
    const none = lookupWalletCapability("ios", "appointment");
    expect(none.region).toBeNull();
  });

  it("unknown platform or unknown template always returns UNSUPPORTED and never throws; no cell claims verified support", () => {
    expect(lookupWalletCapability("windows", "appointment", "EG").status).toBe("UNSUPPORTED");
    expect(lookupWalletCapability("ios", "prescription", "EG").status).toBe("UNSUPPORTED");
    expect(lookupWalletCapability("", "", "").status).toBe("UNSUPPORTED");
    const matrix = createDefaultCapabilityMatrix();
    const flat = JSON.stringify(matrix);
    for (const bad of ["DEVICE_VERIFIED", "ENABLED", "SUPPORT_CLAIMED"]) expect(flat).not.toContain(bad);
    for (const p of ["ios", "android", "huawei", "web", "unknown"]) {
      for (const t of WALLET_TEMPLATE_IDS) {
        const c = lookupWalletCapability(p, t, "EG");
        expect(["PLANNED", "UNVERIFIED", "UNSUPPORTED"]).toContain(c.status);
        expect(c.operations).toEqual([]);
        expect(Object.isFrozen(c)).toBe(true);
        expect(Object.isFrozen(c.operations)).toBe(true);
      }
    }
  });

  it("lookup results are isolated copies (mutating nested array on one result never mutates later lookups)", () => {
    const a = lookupWalletCapability("ios", "appointment", "EG") as unknown as { operations: string[] };
    try { a.operations.push("issue"); } catch { /* frozen allowed */ }
    expect(lookupWalletCapability("ios", "appointment", "EG").operations).toEqual([]);
  });

  it("entry point visibility helper: hidden when kill switch OFF or matrix UNSUPPORTED; PLANNED/UNVERIFIED allowed behind flag", () => {
    expect(shouldShowWalletEntry(false, lookupWalletCapability("ios", "appointment", "EG"))).toBe(false);
    expect(shouldShowWalletEntry(true, lookupWalletCapability("web", "appointment", "EG"))).toBe(false);
    expect(shouldShowWalletEntry(undefined, lookupWalletCapability("ios", "appointment", "EG"))).toBe(true);
    expect(shouldShowWalletEntry(true, lookupWalletCapability("huawei", "appointment", "EG"))).toBe(true);
  });
});
