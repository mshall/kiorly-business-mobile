import { createLinkResolver, type TableConfig } from "../../../packages/deep-links/src";
import { SHARE_ROUTE, type MintRequest, type ShareTransport } from "../../../packages/secure-sharing/src";

/** A deep-links table that includes the share route, like an app would build it (test-only import of the sibling package source). */
export const table: TableConfig = {
  schemes: ["kiorly"],
  maxSegments: 4,
  routes: [{ kind: "home2", heads: ["home"], route: "/", requiresSignIn: false }, SHARE_ROUTE],
};
export const resolver = createLinkResolver(table);
export const HOSTS = ["app.test.kiorly.com"];
export const linkOptions = { via: "web" as const, hosts: HOSTS };

export const SHARE_ID = "shr_0123456789abcdefghjkmnpqrs";
export const CHALLENGE = "grt_0123456789abcdefghjkmnpqrs";
export const GRANT = `${CHALLENGE}.${"ABCDEFGHJKMNPQRSTVWXYZ0123456789ABCDEFGHJKMNPQRSTV".padEnd(52, "0")}`;
export const FAR_FUTURE = 4_102_444_800_000;
export const CODE = "ABCDEFGHJKMNPQRSTVWXYZ0123";

export const baseReq: MintRequest = { scope: "general", category: "document", productKey: "clinic", resourceRef: "res_1" };
export const clinicalReq: MintRequest = { scope: "clinical", category: "report", productKey: "clinic", resourceRef: "res_1", recipientRef: "recipient_1" };

export const okMint = (over: Record<string, unknown> = {}) => ({ shareId: SHARE_ID, secret: CODE, expiresAt: 1_900_000_000_000, maxAccesses: 5, requiresRecipientVerification: false, ...over });

export interface FakeCalls { mint: unknown[]; revoke: string[]; preview: string[]; redeem: [string, string][]; verify: [string, string][] }
export function fakeTransport(over: Partial<Record<keyof ShareTransport, (...a: never[]) => unknown>> = {}): { t: ShareTransport; calls: FakeCalls } {
  const calls: FakeCalls = { mint: [], revoke: [], preview: [], redeem: [], verify: [] };
  const t: ShareTransport = {
    mint: async (r) => { calls.mint.push(r); return over.mint ? (over.mint as () => unknown)() : okMint(); },
    revoke: async (id) => { calls.revoke.push(id); return over.revoke ? (over.revoke as () => unknown)() : { v: 1, revoked: true }; },
    preview: async (id) => { calls.preview.push(id); return over.preview ? (over.preview as () => unknown)() : { v: 1, state: "available", category: "document", clinical: false, requiresCode: true, requiresVerification: false, expiresAt: 1_900_000_000_000 }; },
    redeem: async (id, c) => { calls.redeem.push([id, c]); return over.redeem ? (over.redeem as () => unknown)() : { v: 1, status: "granted", grant: GRANT, expiresAt: FAR_FUTURE }; },
    verify: async (id, p) => { calls.verify.push([id, p]); return over.verify ? (over.verify as () => unknown)() : { v: 1, status: "granted", grant: GRANT, expiresAt: FAR_FUTURE }; },
  };
  return { t, calls };
}
