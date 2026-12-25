import { WALLET_TEMPLATE_IDS } from "./vocabulary";
import { isWalletEnabled } from "./flag";

export type CapabilityCellStatus = "UNSUPPORTED" | "PLANNED" | "UNVERIFIED";
export type CapabilityOperation = "issue" | "update" | "revoke";

export interface WalletCapabilityCell {
  readonly platform: string;
  readonly template: string;
  readonly region: string | null;
  readonly status: CapabilityCellStatus;
  /** Verified supported operations only; empty at 0.2.0 because nothing is verified yet. */
  readonly operations: readonly CapabilityOperation[];
  readonly regionStatus: "UNVERIFIED" | "UNSUPPORTED";
  readonly evidence: null;
}

const PLATFORMS = new Set<string>(["ios", "android", "huawei", "harmonyos", "web", "unknown"]);
const EMPTY_OPS: readonly CapabilityOperation[] = Object.freeze([]);

export function createDefaultCapabilityMatrix(): Readonly<Record<string, Readonly<Record<string, { status: CapabilityCellStatus; regionStatus: "UNVERIFIED" | "UNSUPPORTED" }>>>> {
  const out: Record<string, Record<string, { status: CapabilityCellStatus; regionStatus: "UNVERIFIED" | "UNSUPPORTED" }>> = {};
  for (const p of ["ios", "android", "huawei", "harmonyos", "web", "unknown"]) {
    const row: Record<string, { status: CapabilityCellStatus; regionStatus: "UNVERIFIED" | "UNSUPPORTED" }> = {};
    const status: CapabilityCellStatus = p === "ios" || p === "android" ? "PLANNED" : p === "huawei" || p === "harmonyos" ? "UNVERIFIED" : "UNSUPPORTED";
    for (const t of WALLET_TEMPLATE_IDS) row[t] = Object.freeze({ status, regionStatus: status === "UNSUPPORTED" ? "UNSUPPORTED" : "UNVERIFIED" });
    out[p] = Object.freeze(row);
  }
  return Object.freeze(out);
}

/** Pure lookup by platform, template and optional region. Unknown platform or template defaults to UNSUPPORTED; cells are never promoted above their data. */
export function lookupWalletCapability(platform: string, templateId: string, region?: string): WalletCapabilityCell {
  const p = typeof platform === "string" ? platform.trim().toLowerCase() : "";
  const t = typeof templateId === "string" ? templateId : "";
  const r = typeof region === "string" && region.trim().length > 0 ? region.trim().toUpperCase() : null;

  if (!PLATFORMS.has(p) || !(WALLET_TEMPLATE_IDS as readonly string[]).includes(t)) {
    return Object.freeze({ platform: p || "unknown", template: t, region: r, status: "UNSUPPORTED", operations: EMPTY_OPS, regionStatus: "UNSUPPORTED", evidence: null });
  }
  const status: CapabilityCellStatus = p === "ios" || p === "android" ? "PLANNED" : p === "huawei" || p === "harmonyos" ? "UNVERIFIED" : "UNSUPPORTED";
  const regionStatus = status === "UNSUPPORTED" ? "UNSUPPORTED" : "UNVERIFIED";
  return Object.freeze({ platform: p, template: t, region: r, status, operations: EMPTY_OPS, regionStatus, evidence: null });
}

export function shouldShowWalletEntry(flagValue: boolean | null | undefined, cell: Pick<WalletCapabilityCell, "status">): boolean {
  return isWalletEnabled(flagValue) && cell.status !== "UNSUPPORTED";
}
