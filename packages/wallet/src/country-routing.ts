import { isWalletEnabled } from "./flag";
import { lookupWalletCapability, type WalletCapabilityCell } from "./capability-matrix";
import { providerFor } from "./provider";
import { WALLET_TEMPLATE_IDS, type WalletTemplateId } from "./vocabulary";
import type { WalletPlatform, WalletPorts, WalletProvider } from "./types";

export const WALLET_PROVIDER_FLAG_KEYS: Readonly<Record<WalletProvider, string>> = Object.freeze({
  apple_wallet: "kuxf.wallet_apple",
  google_wallet: "kuxf.wallet_google",
  huawei_wallet: "kuxf.wallet_huawei",
});

export type CountryRegionStatus = "UNVERIFIED" | "UNSUPPORTED" | "VERIFIED";

export interface CountryWalletPolicyEntry {
  readonly country: string;
  readonly allowedProviders: readonly WalletProvider[];
  readonly regionStatus: CountryRegionStatus;
  readonly evidenceRef?: string | null;
}

export interface CountryWalletPolicy {
  entryFor(country: string): CountryWalletPolicyEntry | undefined;
  countries(): readonly string[];
}

const PROVIDERS: readonly WalletProvider[] = ["apple_wallet", "google_wallet", "huawei_wallet"];
const COUNTRY_RE = /^[A-Z]{2}$/;
const EVIDENCE_RE = /^[A-Za-z0-9_:.-]{4,120}$/;
const FALLBACK = "in_app_code" as const;

export function createCountryWalletPolicy(entries: readonly CountryWalletPolicyEntry[] = [], opts: { readonly replaceDefaults?: boolean } = {}): CountryWalletPolicy {
  const base: CountryWalletPolicyEntry[] = opts.replaceDefaults
    ? []
    : ["EG", "SA", "AE"].map((country) => ({ country, allowedProviders: PROVIDERS, regionStatus: "UNVERIFIED", evidenceRef: null }));
  const byCountry = new Map<string, CountryWalletPolicyEntry>();
  for (const raw of [...base, ...entries]) {
    if (!raw || typeof raw !== "object") throw new Error("COUNTRY_POLICY_INVALID");
    const country = String(raw.country ?? "").trim().toUpperCase();
    if (!COUNTRY_RE.test(country)) throw new Error("COUNTRY_POLICY_COUNTRY_INVALID");
    if (!Array.isArray(raw.allowedProviders) || !raw.allowedProviders.every((p) => PROVIDERS.includes(p))) throw new Error("COUNTRY_POLICY_PROVIDER_UNKNOWN");
    if (!["UNVERIFIED", "UNSUPPORTED", "VERIFIED"].includes(raw.regionStatus)) throw new Error("COUNTRY_POLICY_STATUS_INVALID");
    if (raw.regionStatus === "VERIFIED" && (typeof raw.evidenceRef !== "string" || !EVIDENCE_RE.test(raw.evidenceRef))) {
      throw new Error("COUNTRY_POLICY_EVIDENCE_REQUIRED");
    }
    const providers = Object.freeze([...new Set(raw.allowedProviders)]);
    const entry: CountryWalletPolicyEntry = Object.freeze({
      country,
      allowedProviders: providers,
      regionStatus: raw.regionStatus,
      evidenceRef: raw.regionStatus === "VERIFIED" ? (raw.evidenceRef as string) : null,
    });
    byCountry.set(country, entry);
  }
  const frozenMap = new Map(byCountry);
  return Object.freeze({
    entryFor(country: string): CountryWalletPolicyEntry | undefined {
      const key = typeof country === "string" ? country.trim().toUpperCase() : "";
      return frozenMap.get(key);
    },
    countries(): readonly string[] {
      return Object.freeze([...frozenMap.keys()].sort());
    },
  });
}

export const DEFAULT_COUNTRY_WALLET_POLICY: CountryWalletPolicy = createCountryWalletPolicy();

export type CountryRouteReason =
  | "READY_VERIFIED_REGION"
  | "REGION_UNVERIFIED"
  | "COUNTRY_INVALID"
  | "COUNTRY_UNSUPPORTED"
  | "COUNTRY_PROVIDER_NOT_ALLOWED"
  | "PLATFORM_UNSUPPORTED"
  | "TEMPLATE_UNSUPPORTED"
  | "MATRIX_UNSUPPORTED"
  | "KILL_SWITCH"
  | "ADAPTER_NOT_REGISTERED";

export interface CountryWalletRouteResult {
  readonly country: string;
  readonly platform: WalletPlatform;
  readonly templateId: string;
  readonly provider: WalletProvider | null;
  readonly canAttemptNative: boolean;
  readonly reason: CountryRouteReason;
  readonly fallback: typeof FALLBACK;
  readonly regionStatus: CountryRegionStatus;
  readonly evidenceRef: string | null;
  readonly adapterRegistered: boolean;
}

export interface ResolveCountryWalletRouteInput {
  readonly country: string;
  readonly platform: WalletPlatform;
  readonly templateId: WalletTemplateId | string;
  readonly masterFlag?: boolean | null;
  readonly providerFlags?: Readonly<Partial<Record<WalletProvider, boolean | null | undefined>>>;
  readonly adapters?: Readonly<Partial<Record<WalletProvider, WalletPorts>>>;
  readonly policy?: CountryWalletPolicy;
  readonly lookup?: (platform: string, templateId: string, region?: string) => WalletCapabilityCell;
}

/** Pure country route for wallet passes. Readiness only: never claims support without physical-device evidence and never bypasses addPass probe or policy. */
export function resolveCountryWalletRoute(input: ResolveCountryWalletRouteInput): CountryWalletRouteResult {
  const countryNorm = typeof input.country === "string" ? input.country.trim().toUpperCase() : "";
  const platform = input.platform;
  const templateId = String(input.templateId ?? "");
  const build = (partial: Pick<CountryWalletRouteResult, "provider" | "canAttemptNative" | "reason" | "regionStatus"> & Partial<Pick<CountryWalletRouteResult, "evidenceRef" | "adapterRegistered">>): CountryWalletRouteResult =>
    Object.freeze({
      country: countryNorm,
      platform,
      templateId,
      provider: partial.provider,
      canAttemptNative: partial.canAttemptNative,
      reason: partial.reason,
      fallback: FALLBACK,
      regionStatus: partial.regionStatus,
      evidenceRef: partial.evidenceRef ?? null,
      adapterRegistered: partial.adapterRegistered ?? false,
    });

  if (!COUNTRY_RE.test(countryNorm)) return build({ provider: null, canAttemptNative: false, reason: "COUNTRY_INVALID", regionStatus: "UNSUPPORTED" });
  const provider = providerFor(platform);
  if (!provider) return build({ provider: null, canAttemptNative: false, reason: "PLATFORM_UNSUPPORTED", regionStatus: "UNSUPPORTED" });
  if (!(WALLET_TEMPLATE_IDS as readonly string[]).includes(templateId)) return build({ provider, canAttemptNative: false, reason: "TEMPLATE_UNSUPPORTED", regionStatus: "UNSUPPORTED" });
  if (!isWalletEnabled(input.masterFlag) || (input.providerFlags && input.providerFlags[provider] === false)) {
    return build({ provider, canAttemptNative: false, reason: "KILL_SWITCH", regionStatus: "UNSUPPORTED" });
  }
  const cell = (input.lookup ?? lookupWalletCapability)(platform, templateId, countryNorm);
  if (!cell || cell.status === "UNSUPPORTED") return build({ provider, canAttemptNative: false, reason: "MATRIX_UNSUPPORTED", regionStatus: "UNSUPPORTED" });

  const policy = input.policy ?? DEFAULT_COUNTRY_WALLET_POLICY;
  const entry = policy.entryFor(countryNorm);
  if (!entry || entry.regionStatus === "UNSUPPORTED") return build({ provider, canAttemptNative: false, reason: "COUNTRY_UNSUPPORTED", regionStatus: "UNSUPPORTED" });
  if (!entry.allowedProviders.includes(provider)) return build({ provider, canAttemptNative: false, reason: "COUNTRY_PROVIDER_NOT_ALLOWED", regionStatus: entry.regionStatus });

  const adapters = input.adapters;
  const adapterRegistered = !!(adapters && Object.prototype.hasOwnProperty.call(adapters, provider) && adapters[provider] != null);
  if (!adapterRegistered) return build({ provider, canAttemptNative: false, reason: "ADAPTER_NOT_REGISTERED", regionStatus: entry.regionStatus });
  if (entry.regionStatus !== "VERIFIED") return build({ provider, canAttemptNative: false, reason: "REGION_UNVERIFIED", regionStatus: entry.regionStatus, adapterRegistered });

  return build({ provider, canAttemptNative: true, reason: "READY_VERIFIED_REGION", regionStatus: "VERIFIED", evidenceRef: entry.evidenceRef, adapterRegistered });
}

/** Returns native ports only for a route whose canAttemptNative is true; never hands out ports from an unverified-country route. */
export function selectCountryWalletPorts(adapters: Readonly<Partial<Record<WalletProvider, WalletPorts>>> | undefined, route: CountryWalletRouteResult): WalletPorts | null {
  if (!adapters || !route.canAttemptNative || !route.provider) return null;
  return adapters[route.provider] ?? null;
}
