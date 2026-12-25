import type { NotificationMessageKey } from "./errors";

export type NotificationLocale = "ar" | "en" | "fr" | "es";
export type NotificationCategoryId = "general" | "reminder" | "security";

export interface BuildOptionsLike {
  readonly via: "web" | "scheme";
  readonly hosts?: readonly string[];
  readonly host?: string;
  readonly locale?: string;
  readonly cc?: string;
}

export interface ResolveOptionsLike {
  readonly hosts?: readonly string[];
  readonly allowInsecureLocal?: boolean;
  readonly liveMarkets?: readonly string[];
  readonly defaultMarket?: string;
}

/** Exact structural signature of @kiorly/deep-links LinkResolver["build"]. */
export type DeepLinkBuildFn = (kind: string, arg: { readonly id?: string; readonly key?: string } | undefined, options: BuildOptionsLike) => string | null;

export interface LinkTargetLike {
  readonly kind: string;
  readonly route: string;
  readonly requiresSignIn: boolean;
  readonly [extra: string]: unknown;
}

/** Exact structural signature of @kiorly/deep-links LinkResolver["resolve"]. */
export type DeepLinkResolveFn = (raw: unknown, options?: ResolveOptionsLike) => LinkTargetLike;

export interface CategoryDefinition {
  readonly id: NotificationCategoryId;
  readonly titleKey: NotificationMessageKey;
  readonly bodyKey: NotificationMessageKey;
  readonly channel: string;
  readonly allowedActionIds: readonly string[];
  readonly ackAllowed: boolean;
}

export interface DeepLinkTargetInput {
  readonly kind: string;
  readonly id?: string;
  readonly key?: string;
}

export interface QuietLinkPorts {
  buildLink: DeepLinkBuildFn;
  buildOptions: BuildOptionsLike;
}

export interface QuietPayloadInput {
  categoryId: string;
  reference: string;
  target?: DeepLinkTargetInput;
  actionIds?: readonly string[];
  locale?: NotificationLocale;
  ackKey?: string;
}

export interface NotificationActionItem {
  readonly id: string;
}

export interface NotificationPayload {
  readonly v: 1;
  readonly category: NotificationCategoryId;
  readonly title: string;
  readonly body: string;
  readonly channel: string;
  readonly reference: string;
  readonly actions: readonly NotificationActionItem[];
  readonly locale: NotificationLocale;
  readonly link?: string;
  readonly ackKey?: string;
}

export type QuietPayloadOutcome = { status: "ok"; payload: NotificationPayload } | { status: "refused"; reason: string; messageKey: NotificationMessageKey };

export interface NotificationEvent {
  type: "notification.payload" | "notification.tap" | "notification.ack";
  status: string;
  reason?: string;
}

export interface NotificationCommonConfig {
  isEnabled?: () => boolean;
  onEvent?: (event: NotificationEvent) => void;
}

export interface TapInput {
  data: unknown;
  actionId?: unknown;
}

export interface TapDeps {
  resolveLink: DeepLinkResolveFn;
  resolveOptions?: ResolveOptionsLike;
}

export interface ClassBAckOperation {
  readonly kind: "notification.acknowledge";
  readonly opClass: "B";
  readonly category: NotificationCategoryId;
  readonly actionId: "acknowledge";
  readonly reference: string;
  readonly idempotencyKey: string;
}

export type NotificationTapOutcome =
  | { status: "route"; actionId: "open"; target: LinkTargetLike }
  | { status: "ack"; operation: ClassBAckOperation }
  | { status: "refused"; reason: string; messageKey: NotificationMessageKey };

export interface AckLedgerPort {
  /** Atomic check-and-mark: returns true once per key, false on replay. Must throw on failure. */
  claim(key: string): Promise<boolean>;
}

export type AckSendPort = (operation: ClassBAckOperation) => Promise<boolean>;

export interface AckDispatchResult {
  status: "sent" | "duplicate" | "failed" | "refused" | "disabled";
  reason?: string;
  idempotencyKey?: string;
  messageKey: NotificationMessageKey;
}
