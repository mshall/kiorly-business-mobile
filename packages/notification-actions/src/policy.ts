import type { NotificationCommonConfig, NotificationEvent, NotificationLocale } from "./types";

const LOCALES = new Set<string>(["ar", "en", "fr", "es"]);

export const isNotificationLocale = (v: unknown): v is NotificationLocale => typeof v === "string" && LOCALES.has(v);

export function emitNotificationEvent(sink: NotificationCommonConfig["onEvent"], event: NotificationEvent): void {
  if (!sink) return;
  const clean: NotificationEvent = event.reason !== undefined ? { type: event.type, status: event.status, reason: event.reason } : { type: event.type, status: event.status };
  try { sink(clean); } catch { /* diagnostic sink failures never affect actions */ }
}

export function isPackageEnabled(cfg?: NotificationCommonConfig): boolean {
  if (!cfg || !cfg.isEnabled) return true;
  try { return cfg.isEnabled() !== false; } catch { return false; }
}

export function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
