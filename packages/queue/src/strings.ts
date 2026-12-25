import { queueMessage, type QueueLocale, type QueueMessageKey } from "./messages";
import type { QueueState, QueueView } from "./types";

const STATE_KEYS: Record<QueueState, QueueMessageKey> = {
  WAITING: "queue.state.waiting",
  CALLED: "queue.state.called",
  IN_PROGRESS: "queue.state.in_progress",
  DONE: "queue.state.done",
  NO_SHOW: "queue.state.no_show",
  CANCELLED: "queue.state.cancelled",
};

export function formatEstimateText(locale: QueueLocale, minutes: number | null): string | null {
  if (minutes === null || !Number.isFinite(minutes)) return null;
  return queueMessage(locale, "queue.about_minutes").replace("{n}", String(Math.max(0, Math.round(minutes))));
}

export function positionAheadText(locale: QueueLocale, position: number | null): string | null {
  if (position === null || !Number.isFinite(position)) return null;
  return queueMessage(locale, "queue.ahead").replace("{n}", String(Math.max(0, Math.floor(position) - 1)));
}

export function stateLabel(locale: QueueLocale, state: QueueState): string {
  return queueMessage(locale, STATE_KEYS[state] ?? "queue.state.waiting");
}

export function createAnnouncementLimiter(opts: { readonly now: () => number; readonly minIntervalMs: number }): {
  next(view: QueueView, locale: QueueLocale): string | null;
} {
  let lastEmitTime: number | null = null;
  let lastEmittedText: string | null = null;
  return {
    next(view, locale) {
      const label = stateLabel(locale, view.state);
      const ahead = view.state === "WAITING" ? positionAheadText(locale, view.position) : null;
      const est = view.state === "WAITING" ? formatEstimateText(locale, view.estimatedWaitMinutes) : null;
      const text = [label, ahead, est].filter((s): s is string => s !== null).join(" - ");
      const t = opts.now();
      if (text === lastEmittedText) return null;
      if (lastEmitTime !== null && t - lastEmitTime < opts.minIntervalMs) return null;
      lastEmitTime = t;
      lastEmittedText = text;
      return text;
    },
  };
}
