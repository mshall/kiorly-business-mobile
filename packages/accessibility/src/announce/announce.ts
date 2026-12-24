export type Politeness = "polite" | "assertive";
export interface Announcement { readonly message: string; readonly politeness: Politeness }
/** Port to the platform screen reader (live region on web, AccessibilityInfo.announceForAccessibility in the app). The fallback does nothing. */
export interface AnnouncePort { announce(message: string, politeness: Politeness): void }
export const noopAnnouncePort: AnnouncePort = { announce: () => undefined };

export interface AnnouncementQueue {
  /** `false` when the message was empty or refused because the queue is full of assertive messages. */
  enqueue(message: string, politeness?: Politeness): boolean;
  /** Assertive first, first in first out inside a class. */
  next(): Announcement | undefined;
  size(): number;
  clear(): void;
}

const cut = (s: string, max: number): string => { const cps = Array.from(s); return cps.length <= max ? s : cps.slice(0, max).join(""); };

/**
 * SC 4.1.3 status messages. A bounded queue so a burst of updates cannot flood a screen reader: duplicates coalesce (and may upgrade to assertive),
 * when full the oldest polite message goes first. Messages come from the caller (use `a11yString`); never put identifiers or clinical values in them.
 */
export function createAnnouncementQueue(opts: { maxPending?: number; maxLength?: number } = {}): AnnouncementQueue {
  const maxPending = Math.max(1, Math.floor(opts.maxPending ?? 5));
  const maxLength = Math.max(1, Math.floor(opts.maxLength ?? 200));
  let items: Announcement[] = [];
  return {
    enqueue(message, politeness = "polite") {
      if (typeof message !== "string") return false;
      const text = cut(message.trim(), maxLength);
      if (!text) return false;
      const level: Politeness = politeness === "assertive" ? "assertive" : "polite";
      const dup = items.findIndex((i) => i.message === text);
      if (dup >= 0) {
        if (level === "assertive" && items[dup]!.politeness !== "assertive") items[dup] = { message: text, politeness: "assertive" };
        return true;
      }
      if (items.length >= maxPending) {
        const polite = items.findIndex((i) => i.politeness === "polite");
        if (polite >= 0) items.splice(polite, 1);
        else if (level === "assertive") items.shift();
        else return false;
      }
      items.push({ message: text, politeness: level });
      return true;
    },
    next() {
      const i = items.findIndex((x) => x.politeness === "assertive");
      const at = i >= 0 ? i : 0;
      return items.length ? items.splice(at, 1)[0] : undefined;
    },
    size: () => items.length,
    clear() { items = []; },
  };
}

/** Drains the queue into a port. A throwing port never stops the drain and never throws out. */
export function flushAnnouncements(queue: AnnouncementQueue, port: AnnouncePort): { delivered: number; failed: number } {
  let delivered = 0; let failed = 0;
  for (let a = queue.next(); a; a = queue.next()) {
    try { port.announce(a.message, a.politeness); delivered += 1; } catch { failed += 1; }
  }
  return { delivered, failed };
}
