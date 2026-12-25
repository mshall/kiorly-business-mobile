export const NOTIFICATION_ACTIONS_FLAG_KEY = "kuxf.notification_actions" as const;
export const NOTIFICATION_ACTIONS_VERSION = "0.1.0" as const;
export const isNotificationActionsEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
