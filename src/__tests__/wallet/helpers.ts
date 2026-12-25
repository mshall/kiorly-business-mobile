import type { PassDraft, SignedPass, WalletConfig, WalletEvent, WalletPlatform, WalletProvider } from "../../../packages/wallet/src";

export const NOW = 1_900_000_000_000;
export const DAY = 86_400_000;
export const REF = "ref_0123456789abcdefghjk";
export const appt = (over: Record<string, unknown> = {}): PassDraft => ({ kind: "appointment", opaqueRef: REF, startsAt: NOW + 2 * DAY, expiresAt: NOW + 2 * DAY + 3_600_000, ...over }) as PassDraft;
export const queue = (over: Record<string, unknown> = {}): PassDraft => ({ kind: "queue_ticket", opaqueRef: REF, expiresAt: NOW + 3_600_000, ...over }) as PassDraft;
export const member = (over: Record<string, unknown> = {}): PassDraft => ({ kind: "membership", opaqueRef: REF, expiresAt: NOW + 100 * DAY, ...over }) as PassDraft;

export interface Calls { add: [WalletProvider, SignedPass][]; issue: [PassDraft, WalletProvider][]; canAdd: WalletProvider[]; contains: [WalletProvider, string][]; events: WalletEvent[] }
export function fakeConfig(platform: WalletPlatform = "ios", over: { canAdd?: boolean | undefined | "throw"; contains?: boolean | undefined; add?: "added" | "cancelled" | "throw"; issuer?: "ok" | "none" | "throw" | "bad_provider" | "empty"; isEnabled?: boolean | null | undefined; omitCanAdd?: boolean; omitContains?: boolean } = {}): { config: WalletConfig; calls: Calls } {
  const calls: Calls = { add: [], issue: [], canAdd: [], contains: [], events: [] };
  const config: WalletConfig = {
    isEnabled: "isEnabled" in over ? over.isEnabled : true,
    now: () => NOW,
    onEvent: (e) => { calls.events.push(e); },
    ports: {
      platform: () => platform,
      ...(over.omitCanAdd ? {} : { canAdd: async (p: WalletProvider) => { calls.canAdd.push(p); if (over.canAdd === "throw") throw new Error("native failure with secret " + REF); return "canAdd" in over ? (over.canAdd as boolean | undefined) : true; } }),
      ...(over.omitContains ? {} : { contains: async (p: WalletProvider, ref: string) => { calls.contains.push([p, ref]); return over.contains; } }),
      add: async (p, s) => { calls.add.push([p, s]); if (over.add === "throw") throw new Error("native failure with secret " + REF); return over.add ?? "added"; },
    },
    ...(over.issuer === "none" ? {} : {
      issuer: {
        issue: async (d: PassDraft, p: WalletProvider) => {
          calls.issue.push([d, p]);
          if (over.issuer === "throw") throw new Error("server said " + REF);
          if (over.issuer === "bad_provider") return { provider: p === "apple_wallet" ? "google_wallet" : "apple_wallet", token: "t" } as SignedPass;
          if (over.issuer === "empty") return { provider: p, token: "" } as SignedPass;
          return { provider: p, token: "signed-opaque-token" };
        },
      },
    }),
  };
  return { config, calls };
}
