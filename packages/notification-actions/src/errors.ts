export type NotificationMessageKey =
  | "notif.payload.ok"
  | "notif.payload.invalid_category"
  | "notif.payload.unexpected_field"
  | "notif.payload.invalid_reference"
  | "notif.payload.invalid_actions"
  | "notif.payload.invalid_link"
  | "notif.tap.route_ready"
  | "notif.tap.ack_ready"
  | "notif.tap.refused"
  | "notif.ack.sent"
  | "notif.ack.duplicate"
  | "notif.ack.failed"
  | "notif.disabled"
  | "notif.config_invalid"
  | "quiet.general.title"
  | "quiet.general.body"
  | "quiet.reminder.title"
  | "quiet.reminder.body"
  | "quiet.security.title"
  | "quiet.security.body"
  | "label.action.open"
  | "label.action.acknowledge";

export type NotificationActionsErrorCode = "NOTIFICATION_CONFIG_INVALID";

export class NotificationActionsError extends Error {
  readonly code: NotificationActionsErrorCode;
  readonly messageKey: NotificationMessageKey;
  constructor(code: NotificationActionsErrorCode = "NOTIFICATION_CONFIG_INVALID") {
    super(code);
    this.name = "NotificationActionsError";
    this.code = code;
    this.messageKey = "notif.config_invalid";
  }
}
