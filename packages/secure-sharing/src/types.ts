// Public types of @kiorly/secure-sharing. API_VERSION covers this file, the transport port and the flow signatures: it changes only with a major version.
export const API_VERSION = 1 as const;

export type ShareLocale = "ar" | "en" | "fr" | "es";
export type ShareScope = "general" | "clinical";
/** Content-free categories: the only thing a preview may say about what is shared. */
export type ShareCategory = "document" | "report" | "image" | "other";

/** What the sender asks for. `resourceRef` and `recipientRef` are opaque ids that travel in the request body only (never in a link, preview, notification or log). */
export interface MintRequest {
  readonly scope: ShareScope;
  readonly category: ShareCategory;
  readonly productKey: string;
  readonly resourceRef: string;
  /** Opaque id of the intended recipient record (never a name, phone number or e-mail). Required for the clinical scope; its presence turns on recipient verification. */
  readonly recipientRef?: string;
  readonly ttlSeconds?: number;
  readonly maxAccesses?: number;
}
export interface MintResponse { readonly shareId: string; readonly secret: string; readonly expiresAt: number; readonly maxAccesses: number; readonly requiresRecipientVerification: boolean }

export type SharePreview =
  | { readonly state: "unavailable" }
  | { readonly state: "rate_limited"; readonly retryAfterSeconds: number }
  | { readonly state: "available"; readonly category: ShareCategory; readonly clinical: boolean; readonly requiresVerification: boolean; readonly expiresAt: number };

export type RedeemResult =
  | { readonly status: "granted"; readonly expiresAt: number }
  | { readonly status: "verification_required"; readonly challengeId: string }
  | { readonly status: "denied" }
  | { readonly status: "rate_limited"; readonly retryAfterSeconds: number }
  | { readonly status: "disabled" };

/** Network port. Responses are `unknown` on purpose: the package validates every one strictly (closed shapes, unknown keys refused) before it uses it. */
export interface ShareTransport {
  mint(req: MintRequest): Promise<unknown>;
  revoke(shareId: string): Promise<unknown>;
  preview(shareId: string): Promise<unknown>;
  redeem(shareId: string, code: string): Promise<unknown>;
  verify(challengeId: string, proof: string): Promise<unknown>;
}

/** Same call shape as `LinkResolver.build` of `@kiorly/deep-links`. The package never builds a URL itself. */
export type ShareLinkBuilder = (kind: string, arg: { readonly id?: string; readonly key?: string } | undefined, options: { readonly via: "web" | "scheme"; readonly hosts?: readonly string[]; readonly host?: string; readonly locale?: string; readonly cc?: string }) => string | null;
export interface ShareLinkOptions { readonly via: "web" | "scheme"; readonly hosts?: readonly string[]; readonly host?: string; readonly locale?: string; readonly cc?: string }
