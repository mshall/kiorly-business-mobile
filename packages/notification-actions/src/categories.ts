import type { CategoryDefinition, NotificationCategoryId } from "./types";

const freezeActions = (ids: readonly string[]): readonly string[] => Object.freeze([...ids]);

export const DEFAULT_NOTIFICATION_CATEGORIES: readonly CategoryDefinition[] = Object.freeze([
  Object.freeze({ id: "general", titleKey: "quiet.general.title", bodyKey: "quiet.general.body", channel: "kiorly_general", allowedActionIds: freezeActions(["open", "acknowledge"]), ackAllowed: true }),
  Object.freeze({ id: "reminder", titleKey: "quiet.reminder.title", bodyKey: "quiet.reminder.body", channel: "kiorly_reminders", allowedActionIds: freezeActions(["open", "acknowledge"]), ackAllowed: true }),
  Object.freeze({ id: "security", titleKey: "quiet.security.title", bodyKey: "quiet.security.body", channel: "kiorly_security", allowedActionIds: freezeActions(["open"]), ackAllowed: false }),
]);

const BY_ID = new Map<string, CategoryDefinition>(DEFAULT_NOTIFICATION_CATEGORIES.map((c) => [c.id, c] as const));

export function getCategoryDefinition(id: unknown): CategoryDefinition | undefined {
  if (typeof id !== "string") return undefined;
  return BY_ID.get(id);
}

export function isNotificationCategoryId(id: unknown): id is NotificationCategoryId {
  return getCategoryDefinition(id) !== undefined;
}

const ACTION_ID_RE = /^[a-z][a-z0-9_]{0,23}$/;
export function isOpaqueActionId(v: unknown): v is string {
  return typeof v === "string" && ACTION_ID_RE.test(v);
}

const OPAQUE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
export function isOpaqueToken(v: unknown, minLen: number, maxLen: number): v is string {
  return typeof v === "string" && v.length >= minLen && v.length <= maxLen && OPAQUE_RE.test(v);
}

export const isOpaqueReference = (v: unknown): v is string => isOpaqueToken(v, 12, 64);
