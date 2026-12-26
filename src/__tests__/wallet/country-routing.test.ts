import {
  DEFAULT_COUNTRY_WALLET_POLICY, WALLET_PROVIDER_FLAG_KEYS, WALLET_VERSION, createCountryWalletPolicy,
  resolveCountryWalletRoute, selectCountryWalletPorts, type CountryWalletPolicyEntry,
} from "../../../packages/wallet/src";
import type { WalletPorts } from "../../../packages/wallet/src";

const ports = (platform: "ios" | "android" | "huawei"): WalletPorts => ({ platform: () => platform, add: async () => "added" });
const adapters = { apple_wallet: ports("ios"), google_wallet: ports("android"), huawei_wallet: ports("huawei") };
const baseInput = {
  country: "EG",
  platform: "ios" as const,
  templateId: "appointment",
  adapters,
};

describe("country wallet route policy (KUXF-WALLET-ACCOUNTS-1 / BOARD-V1 2b)", () => {
  test("version and provider flag key map match contracts constants", () => {
    expect(WALLET_VERSION).toBe("0.3.0");
    expect(WALLET_PROVIDER_FLAG_KEYS).toEqual({
      apple_wallet: "kuxf.wallet_apple",
      google_wallet: "kuxf.wallet_google",
      huawei_wallet: "kuxf.wallet_huawei",
    });
  });

  test("default policy covers EG, SA, AE as UNVERIFIED only and never marks native attempt ready without evidence", () => {
    expect(DEFAULT_COUNTRY_WALLET_POLICY.countries()).toEqual(["AE", "EG", "SA"]);
    for (const c of ["EG", "SA", "AE"]) {
      const r = resolveCountryWalletRoute({ ...baseInput, country: c });
      expect(r.canAttemptNative).toBe(false);
      expect(r.reason).toBe("REGION_UNVERIFIED");
      expect(r.fallback).toBe("in_app_code");
      expect(r.regionStatus).toBe("UNVERIFIED");
      expect(r.evidenceRef).toBeNull();
    }
  });

  test("unlisted or malformed country codes fail closed to in_app_code, never throw", () => {
    const unlisted = resolveCountryWalletRoute({ ...baseInput, country: "FR" });
    expect(unlisted).toMatchObject({ canAttemptNative: false, reason: "COUNTRY_UNSUPPORTED", regionStatus: "UNSUPPORTED", fallback: "in_app_code" });
    for (const bad of ["", "E", "EGY", "EG1", " 1 ", "XX!"]) {
      const r = resolveCountryWalletRoute({ ...baseInput, country: bad });
      expect(r.canAttemptNative).toBe(false);
      expect(r.reason).toBe("COUNTRY_INVALID");
      expect(r.fallback).toBe("in_app_code");
    }
  });

  test("country input normalises case and whitespace", () => {
    const r = resolveCountryWalletRoute({ ...baseInput, country: " eg " });
    expect(r.country).toBe("EG");
    expect(r.reason).toBe("REGION_UNVERIFIED");
  });

  test("unsupported platform, unknown template and UNSUPPORTED matrix cell never route to native", () => {
    for (const p of ["web", "unknown"] as const) {
      expect(resolveCountryWalletRoute({ ...baseInput, platform: p }).reason).toBe("PLATFORM_UNSUPPORTED");
    }
    expect(resolveCountryWalletRoute({ ...baseInput, templateId: "not_a_template" }).reason).toBe("TEMPLATE_UNSUPPORTED");
    const customLookup = () => ({ platform: "ios", template: "appointment", region: "EG", status: "UNSUPPORTED" as const, operations: [], regionStatus: "UNSUPPORTED" as const, evidence: null });
    expect(resolveCountryWalletRoute({ ...baseInput, lookup: customLookup }).reason).toBe("MATRIX_UNSUPPORTED");
  });

  test("master and per-provider kill switches block route with in_app_code fallback", () => {
    const policy = createCountryWalletPolicy([{ country: "EG", allowedProviders: ["apple_wallet"], regionStatus: "VERIFIED", evidenceRef: "MATRIX:eg-1" }]);
    const inBase = { ...baseInput, policy };
    expect(resolveCountryWalletRoute({ ...inBase, masterFlag: false }).reason).toBe("KILL_SWITCH");
    expect(resolveCountryWalletRoute({ ...inBase, masterFlag: null }).canAttemptNative).toBe(true);
    expect(resolveCountryWalletRoute({ ...inBase, providerFlags: { apple_wallet: false } }).reason).toBe("KILL_SWITCH");
    expect(resolveCountryWalletRoute({ ...inBase, providerFlags: { google_wallet: false } }).canAttemptNative).toBe(true);
  });

  test("VERIFIED policy without evidence reference is refused at config build time", () => {
    for (const evidenceRef of [undefined, null, "", "x", "bad ref with spaces"]) {
      expect(() => createCountryWalletPolicy([{ country: "EG", allowedProviders: ["apple_wallet"], regionStatus: "VERIFIED", evidenceRef }])).toThrow("COUNTRY_POLICY_EVIDENCE_REQUIRED");
    }
  });

  test("policy config validation rejects bad country, unknown provider and unknown status", () => {
    expect(() => createCountryWalletPolicy([{ country: "EGY", allowedProviders: ["apple_wallet"], regionStatus: "UNVERIFIED" }])).toThrow("COUNTRY_POLICY_COUNTRY_INVALID");
    expect(() => createCountryWalletPolicy([{ country: "EG", allowedProviders: ["samsung_pay" as never], regionStatus: "UNVERIFIED" }])).toThrow("COUNTRY_POLICY_PROVIDER_UNKNOWN");
    expect(() => createCountryWalletPolicy([{ country: "EG", allowedProviders: ["apple_wallet"], regionStatus: "SUPPORTED" as never }])).toThrow("COUNTRY_POLICY_STATUS_INVALID");
    expect(DEFAULT_COUNTRY_WALLET_POLICY.entryFor("EG")!.regionStatus).toBe("UNVERIFIED");
  });

  test("policy overrides replace by country without mutating base or other countries and freeze entries", () => {
    const custom = createCountryWalletPolicy([
      { country: "eg", allowedProviders: ["apple_wallet"], regionStatus: "VERIFIED", evidenceRef: "MATRIX:eg-2026-12" },
      { country: "SA", allowedProviders: [], regionStatus: "UNSUPPORTED" },
    ]);
    expect(custom.countries()).toEqual(["AE", "EG", "SA"]);
    expect(custom.entryFor("EG")!.allowedProviders).toEqual(["apple_wallet"]);
    expect(Object.isFrozen(custom.entryFor("EG"))).toBe(true);
    expect(Object.isFrozen(custom.entryFor("EG")!.allowedProviders)).toBe(true);
    expect(DEFAULT_COUNTRY_WALLET_POLICY.entryFor("EG")!.regionStatus).toBe("UNVERIFIED");
    expect(resolveCountryWalletRoute({ ...baseInput, policy: custom }).canAttemptNative).toBe(true);
    expect(resolveCountryWalletRoute({ ...baseInput, platform: "android", policy: custom }).reason).toBe("COUNTRY_PROVIDER_NOT_ALLOWED");
    expect(resolveCountryWalletRoute({ ...baseInput, country: "SA", policy: custom }).reason).toBe("COUNTRY_UNSUPPORTED");
  });

  test("replaceDefaults true drops default countries completely", () => {
    const p = createCountryWalletPolicy([{ country: "DE", allowedProviders: ["apple_wallet"], regionStatus: "UNVERIFIED" }], { replaceDefaults: true });
    expect(p.countries()).toEqual(["DE"]);
    expect(p.entryFor("EG")).toBeUndefined();
  });

  test("adapter registry requirement: missing or null adapter is ADAPTER_NOT_REGISTERED and ports selector returns null", () => {
    const policy = createCountryWalletPolicy([{ country: "EG", allowedProviders: ["apple_wallet"], regionStatus: "VERIFIED", evidenceRef: "MATRIX:eg-1" }]);
    for (const ad of [undefined, {}, { apple_wallet: null as never }]) {
      const r = resolveCountryWalletRoute({ ...baseInput, policy, adapters: ad });
      expect(r.canAttemptNative).toBe(false);
      expect(r.reason).toBe("ADAPTER_NOT_REGISTERED");
      expect(r.adapterRegistered).toBe(false);
      expect(selectCountryWalletPorts(ad as never, r)).toBeNull();
    }
    const good = resolveCountryWalletRoute({ ...baseInput, policy });
    expect(good.canAttemptNative).toBe(true);
    expect(good.adapterRegistered).toBe(true);
    expect(good.evidenceRef).toBe("MATRIX:eg-1");
    expect(selectCountryWalletPorts(adapters, good)).toBe(adapters.apple_wallet);
    expect(selectCountryWalletPorts(adapters, { ...good, canAttemptNative: false })).toBeNull();
    expect(selectCountryWalletPorts(adapters, { ...good, provider: null })).toBeNull();
    expect(selectCountryWalletPorts(undefined, good)).toBeNull();
  });

  test("Huawei platform only ever selects huawei_wallet and never falls back to Google or Apple", () => {
    const verifiedPolicy = createCountryWalletPolicy([
      { country: "EG", allowedProviders: ["apple_wallet", "google_wallet", "huawei_wallet"], regionStatus: "VERIFIED", evidenceRef: "MATRIX:eg-all" },
    ]);
    const r = resolveCountryWalletRoute({ ...baseInput, platform: "huawei", policy: verifiedPolicy });
    expect(r.provider).toBe("huawei_wallet");
    expect(selectCountryWalletPorts(adapters, r)).toBe(adapters.huawei_wallet);

    const huaweiOnlyCountry = createCountryWalletPolicy([
      { country: "EG", allowedProviders: ["huawei_wallet"], regionStatus: "VERIFIED", evidenceRef: "MATRIX:eg-huawei" },
    ]);
    const iosRoute = resolveCountryWalletRoute({ ...baseInput, platform: "ios", policy: huaweiOnlyCountry });
    expect(iosRoute.canAttemptNative).toBe(false);
    expect(iosRoute.reason).toBe("COUNTRY_PROVIDER_NOT_ALLOWED");
    expect(selectCountryWalletPorts(adapters, iosRoute)).toBeNull();
  });

  test("all three required item-2 templates are accepted by route template check", () => {
    for (const templateId of ["appointment", "membership", "queue_ticket"]) {
      const r = resolveCountryWalletRoute({ ...baseInput, templateId });
      expect(r.reason).toBe("REGION_UNVERIFIED");
      expect(r.reason).not.toBe("TEMPLATE_UNSUPPORTED");
    }
  });

  test("policy entries are immutable inputs: mutating input array after build does not change policy", () => {
    const inputEntry: CountryWalletPolicyEntry = { country: "EG", allowedProviders: ["apple_wallet"], regionStatus: "UNVERIFIED" };
    const p = createCountryWalletPolicy([inputEntry], { replaceDefaults: true });
    (inputEntry.allowedProviders as string[]).length = 0;
    expect(p.entryFor("EG")!.allowedProviders).toEqual(["apple_wallet"]);
  });
});
