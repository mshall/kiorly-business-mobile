import type { NotificationMessageKey } from "./errors";
import { getCategoryDefinition, isOpaqueActionId, isOpaqueReference, isOpaqueToken } from "./categories";
import { notificationMessage } from "./messages";
import { emitNotificationEvent, isNotificationLocale, isPackageEnabled, isPlainRecord } from "./policy";
import type { NotificationActionItem, NotificationCommonConfig, NotificationLocale, NotificationPayload, QuietLinkPorts, QuietPayloadInput, QuietPayloadOutcome } from "./types";

const ALLOWED_INPUT_KEYS = new Set<string>(["categoryId", "reference", "target", "actionIds", "locale", "ackKey"]);
const ALLOWED_TARGET_KEYS = new Set<string>(["kind", "id", "key"]);
const TARGET_KIND_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

export function buildQuietPayload(input: QuietPayloadInput, links?: QuietLinkPorts, cfg?: NotificationCommonConfig): QuietPayloadOutcome {
  const refuse = (reason: string, messageKey: NotificationMessageKey): QuietPayloadOutcome => {
    emitNotificationEvent(cfg?.onEvent, { type: "notification.payload", status: "refused", reason });
    return { status: "refused", reason, messageKey };
  };

  if (!isPackageEnabled(cfg)) return refuse("disabled", "notif.disabled");
  if (!isPlainRecord(input)) return refuse("invalid_input", "notif.config_invalid");
  for (const k of Object.keys(input)) if (!ALLOWED_INPUT_KEYS.has(k)) return refuse("unexpected_payload_field", "notif.payload.unexpected_field");

  const def = getCategoryDefinition(input.categoryId);
  if (!def) return refuse("unknown_category", "notif.payload.invalid_category");
  if (!isOpaqueReference(input.reference)) return refuse("invalid_reference", "notif.payload.invalid_reference");

  const locale: NotificationLocale = input.locale === undefined ? "en" : input.locale;
  if (!isNotificationLocale(locale)) return refuse("invalid_locale", "notif.config_invalid");

  const actionIds: readonly unknown[] = input.actionIds === undefined ? ["open"] : input.actionIds;
  if (!Array.isArray(actionIds)) return refuse("invalid_action_ids", "notif.payload.invalid_actions");
  for (const a of actionIds) {
    if (!isOpaqueActionId(a) || !def.allowedActionIds.includes(a)) return refuse("invalid_action_ids", "notif.payload.invalid_actions");
    if (a === "acknowledge" && !def.ackAllowed) return refuse("invalid_action_ids", "notif.payload.invalid_actions");
  }

  let ackKey: string | undefined;
  if (actionIds.includes("acknowledge")) {
    if (input.ackKey === undefined) return refuse("ack_key_required", "notif.payload.invalid_reference");
    if (!isOpaqueToken(input.ackKey, 8, 64)) return refuse("invalid_reference", "notif.payload.invalid_reference");
    ackKey = input.ackKey;
  } else if (input.ackKey !== undefined && isOpaqueToken(input.ackKey, 8, 64)) {
    ackKey = input.ackKey;
  }

  let link: string | undefined;
  if (input.target !== undefined) {
    if (!isPlainRecord(input.target)) return refuse("invalid_target", "notif.payload.invalid_link");
    for (const k of Object.keys(input.target)) if (!ALLOWED_TARGET_KEYS.has(k)) return refuse("invalid_target", "notif.payload.invalid_link");
    const t = input.target;
    if (typeof t.kind !== "string" || !TARGET_KIND_RE.test(t.kind)) return refuse("invalid_target", "notif.payload.invalid_link");
    if (t.id !== undefined && typeof t.id !== "string") return refuse("invalid_target", "notif.payload.invalid_link");
    if (t.key !== undefined && typeof t.key !== "string") return refuse("invalid_target", "notif.payload.invalid_link");
    if (!links || typeof links.buildLink !== "function") return refuse("link_builder_missing", "notif.payload.invalid_link");

    const arg = t.id !== undefined || t.key !== undefined
      ? { ...(t.id !== undefined ? { id: t.id } : {}), ...(t.key !== undefined ? { key: t.key } : {}) }
      : undefined;
    let built: string | null;
    try { built = links.buildLink(t.kind, arg, links.buildOptions); }
    catch { return refuse("invalid_link", "notif.payload.invalid_link"); }
    if (built === null || typeof built !== "string") return refuse("invalid_link", "notif.payload.invalid_link");
    link = built;
  }

  const actions: readonly NotificationActionItem[] = Object.freeze((actionIds as readonly string[]).map((id) => Object.freeze({ id })));
  const base = {
    v: 1 as const,
    category: def.id,
    title: notificationMessage(locale, def.titleKey),
    body: notificationMessage(locale, def.bodyKey),
    channel: def.channel,
    reference: input.reference,
    actions,
    locale,
  };
  const payload: NotificationPayload = Object.freeze({
    ...base,
    ...(link !== undefined ? { link } : {}),
    ...(ackKey !== undefined ? { ackKey } : {}),
  });
  emitNotificationEvent(cfg?.onEvent, { type: "notification.payload", status: "ok" });
  return { status: "ok", payload };
}
