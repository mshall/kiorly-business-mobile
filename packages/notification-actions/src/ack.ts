import { getCategoryDefinition } from "./categories";
import { emitNotificationEvent, isPackageEnabled } from "./policy";
import type { AckDispatchResult, AckLedgerPort, AckSendPort, ClassBAckOperation, NotificationCommonConfig } from "./types";

export interface AckDispatchDeps {
  ledger: AckLedgerPort;
  send: AckSendPort;
}

export async function dispatchClassBAck(operation: ClassBAckOperation, deps: AckDispatchDeps, cfg?: NotificationCommonConfig): Promise<AckDispatchResult> {
  const done = (r: AckDispatchResult): AckDispatchResult => {
    emitNotificationEvent(cfg?.onEvent, { type: "notification.ack", status: r.status, ...(r.reason !== undefined ? { reason: r.reason } : {}) });
    return r;
  };

  if (!operation || typeof operation !== "object" || operation.opClass !== "B" || operation.kind !== "notification.acknowledge") {
    return done({ status: "refused", reason: "class_not_b", messageKey: "notif.tap.refused" });
  }
  const def = getCategoryDefinition(operation.category);
  if (!def || !def.ackAllowed || typeof operation.idempotencyKey !== "string" || operation.idempotencyKey.length < 5) {
    return done({ status: "refused", reason: "class_not_b", messageKey: "notif.tap.refused" });
  }
  if (!isPackageEnabled(cfg)) {
    return done({ status: "disabled", reason: "disabled", messageKey: "notif.disabled" });
  }
  if (!deps || !deps.ledger || typeof deps.ledger.claim !== "function" || typeof deps.send !== "function") {
    return done({ status: "failed", reason: "ledger_failed", messageKey: "notif.ack.failed" });
  }

  const key = operation.idempotencyKey;
  let claimed: boolean;
  try { claimed = await deps.ledger.claim(key); }
  catch { return done({ status: "failed", reason: "ledger_failed", messageKey: "notif.ack.failed" }); }

  if (claimed !== true) {
    return done({ status: "duplicate", idempotencyKey: key, messageKey: "notif.ack.duplicate" });
  }

  try {
    const ok = await deps.send(operation);
    if (ok === true) return done({ status: "sent", idempotencyKey: key, messageKey: "notif.ack.sent" });
    return done({ status: "failed", reason: "send_failed", idempotencyKey: key, messageKey: "notif.ack.failed" });
  } catch {
    return done({ status: "failed", reason: "send_failed", idempotencyKey: key, messageKey: "notif.ack.failed" });
  }
}
