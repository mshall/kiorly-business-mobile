import { isOpaqueReference, isOpaqueToken } from "./categories";
import { buildQuietPayload } from "./payload";
import { isNotificationLocale, isPackageEnabled, isPlainRecord } from "./policy";
import type { DeepLinkTargetInput, NotificationCommonConfig, NotificationLocale, QuietLinkPorts } from "./types";
import { widgetMessage, type WidgetMessageKey } from "./widget-messages";

export const WIDGETS_FLAG_KEY = "kuxf.widgets" as const;

export function isWidgetsEnabled(flagValue: boolean | null | undefined): boolean {
  return flagValue !== false;
}

export const WIDGET_SURFACES = ["lock_screen", "home_screen", "app_shortcut", "app_intent"] as const;
export type WidgetSurface = (typeof WIDGET_SURFACES)[number];

export const WIDGET_KINDS = ["open_app", "general_update", "general_reminder"] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];

const KIND_TEXT_KEYS: Readonly<Record<WidgetKind, { readonly titleKey: WidgetMessageKey; readonly bodyKey: WidgetMessageKey }>> = Object.freeze({
  open_app: Object.freeze({ titleKey: "widget.open_app.title", bodyKey: "widget.open_app.body" }),
  general_update: Object.freeze({ titleKey: "widget.general_update.title", bodyKey: "widget.general_update.body" }),
  general_reminder: Object.freeze({ titleKey: "widget.general_reminder.title", bodyKey: "widget.general_reminder.body" }),
});

const INPUT_KEYS = new Set<string>(["surface", "kind", "reference", "locale", "target"]);
const TARGET_KEYS = new Set<string>(["kind", "id", "key"]);

export interface WidgetSnapshotInput {
  readonly surface: string;
  readonly kind: string;
  readonly reference: string;
  readonly locale?: NotificationLocale;
  readonly target?: DeepLinkTargetInput;
}

export interface WidgetSnapshot {
  readonly v: 1;
  readonly surface: WidgetSurface;
  readonly kind: WidgetKind;
  readonly title: string;
  readonly body: string;
  readonly shortcutLabel: string;
  readonly reference: string;
  readonly locale: NotificationLocale;
  readonly containsSensitiveData: false;
  readonly link?: string;
}

export type WidgetPolicyOutcome =
  | { readonly status: "ok"; readonly snapshot: WidgetSnapshot }
  | { readonly status: "refused"; readonly reason: string; readonly messageKey: WidgetMessageKey };

function refuse(reason: string, messageKey: WidgetMessageKey): WidgetPolicyOutcome {
  return Object.freeze({ status: "refused", reason, messageKey });
}

function isSurface(v: unknown): v is WidgetSurface {
  return typeof v === "string" && (WIDGET_SURFACES as readonly string[]).includes(v);
}

function isKind(v: unknown): v is WidgetKind {
  return typeof v === "string" && (WIDGET_KINDS as readonly string[]).includes(v);
}

export function buildWidgetSnapshot(input: WidgetSnapshotInput, links?: QuietLinkPorts, cfg?: NotificationCommonConfig): WidgetPolicyOutcome {
  if (!isPackageEnabled(cfg)) return refuse("disabled", "widget.error.disabled");
  if (!isPlainRecord(input)) return refuse("unexpected_field", "widget.error.unexpected_field");
  for (const k of Object.keys(input)) if (!INPUT_KEYS.has(k)) return refuse("unexpected_field", "widget.error.unexpected_field");

  const surface = input.surface;
  const kind = input.kind;
  if (!isSurface(surface)) return refuse("invalid_surface", "widget.error.invalid_surface");
  if (!isKind(kind)) return refuse("invalid_kind", "widget.error.invalid_kind");
  if (!isOpaqueReference(input.reference)) return refuse("invalid_reference", "widget.error.invalid_reference");

  const locale: NotificationLocale = input.locale === undefined ? "en" : input.locale;
  if (!isNotificationLocale(locale)) return refuse("invalid_locale", "widget.error.invalid_locale");

  let link: string | undefined;
  if (input.target !== undefined) {
    if (!isPlainRecord(input.target)) return refuse("invalid_link", "widget.error.invalid_link");
    for (const k of Object.keys(input.target)) if (!TARGET_KEYS.has(k)) return refuse("invalid_link", "widget.error.invalid_link");
    const t = input.target;
    if (t.id !== undefined && !isOpaqueToken(t.id, 1, 64)) return refuse("invalid_link", "widget.error.invalid_link");
    if (t.key !== undefined && !isOpaqueToken(t.key, 1, 64)) return refuse("invalid_link", "widget.error.invalid_link");
    const built = buildQuietPayload(
      { categoryId: "general", reference: input.reference, target: input.target, locale },
      links,
    );
    if (built.status !== "ok" || built.payload.link === undefined) return refuse("invalid_link", "widget.error.invalid_link");
    link = built.payload.link;
  }

  if (!isPackageEnabled(cfg)) return refuse("disabled", "widget.error.disabled");
  const text = KIND_TEXT_KEYS[kind];
  const snapshot: WidgetSnapshot = Object.freeze({
    v: 1,
    surface,
    kind,
    title: widgetMessage(locale, text.titleKey),
    body: widgetMessage(locale, text.bodyKey),
    shortcutLabel: widgetMessage(locale, "widget.shortcut.open"),
    reference: input.reference,
    locale,
    containsSensitiveData: false,
    ...(link !== undefined ? { link } : {}),
  });
  return Object.freeze({ status: "ok", snapshot });
}
