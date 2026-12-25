import type { NotificationMessageKey } from "./errors";
import { getCategoryDefinition, isOpaqueActionId, isOpaqueReference, isOpaqueToken } from "./categories";
import { emitNotificationEvent, isPackageEnabled } from "./policy";
import type { ClassBAckOperation, LinkTargetLike, NotificationCommonConfig, NotificationTapOutcome, TapDeps, TapInput } from "./types";

export function routeNotificationTap(input: TapInput, deps: TapDeps, cfg?: NotificationCommonConfig): NotificationTapOutcome {
  const refuse = (reason: string, messageKey: NotificationMessageKey): NotificationTapOutcome => {
    emitNotificationEvent(cfg?.onEvent, { type: "notification.tap", status: "refused", reason });
    return { status: "refused", reason, messageKey };
  };

  if (!isPackageEnabled(cfg)) return refuse("disabled", "notif.disabled");
  if (!input || !input.data || typeof input.data !== "object" || Array.isArray(input.data)) return refuse("invalid_tap", "notif.tap.refused");
  const data = input.data as Record<string, unknown>;

  const def = getCategoryDefinition(data.category);
  if (!def) return refuse("unknown_category", "notif.payload.invalid_category");

  const rawAction = input.actionId === undefined ? "open" : input.actionId;
  if (typeof rawAction !== "string" || !isOpaqueActionId(rawAction) || !def.allowedActionIds.includes(rawAction)) {
    return refuse("unknown_action", "notif.tap.refused");
  }

  if (rawAction === "open") {
    const link = data.link;
    if (typeof link !== "string" || link.length === 0) return refuse("missing_link", "notif.tap.refused");
    if (!deps || typeof deps.resolveLink !== "function") return refuse("route_resolution_failed", "notif.tap.refused");
    let target: LinkTargetLike;
    try { target = deps.resolveLink(link, deps.resolveOptions); }
    catch { return refuse("route_resolution_failed", "notif.tap.refused"); }
    if (!target || typeof target !== "object" || typeof target.route !== "string") return refuse("route_resolution_failed", "notif.tap.refused");
    emitNotificationEvent(cfg?.onEvent, { type: "notification.tap", status: "route" });
    return { status: "route", actionId: "open", target };
  }

  if (rawAction === "acknowledge" && def.ackAllowed) {
    const ackKey = data.ackKey;
    const reference = data.reference;
    if (!isOpaqueToken(ackKey, 8, 64) || !isOpaqueReference(reference)) return refuse("invalid_reference", "notif.tap.refused");
    const operation: ClassBAckOperation = Object.freeze({
      kind: "notification.acknowledge" as const,
      opClass: "B" as const,
      category: def.id,
      actionId: "acknowledge" as const,
      reference,
      idempotencyKey: `ack:${ackKey}`,
    });
    emitNotificationEvent(cfg?.onEvent, { type: "notification.tap", status: "ack" });
    return { status: "ack", operation };
  }

  return refuse("unknown_action", "notif.tap.refused");
}
