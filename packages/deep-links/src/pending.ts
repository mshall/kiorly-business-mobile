// Pending-route replay: a link that needs a session is held here and replayed once signed in. Memory only (never persisted, never logged), never a token,
// and only an in-app path is accepted, so a held value can never become an open redirect.
export interface PendingRouteStore {
  /** Holds an in-app path. Returns false (and holds nothing) for anything that is not one. Passing null clears. */
  set(route: string | null): boolean;
  /** Returns the held route once and forgets it. */
  take(): string | null;
  peek(): string | null;
  clear(): void;
}

const IN_APP_ROUTE_RE = /^\/(?!\/)[^\\\u0000-\u001f\u007f\s]*$/;
/** An in-app route: one leading "/", no scheme or host, no backslash, control or whitespace, no `..` segment, bounded length. */
export const isInAppRoute = (r: unknown): r is string => typeof r === "string" && r.length <= 2048 && IN_APP_ROUTE_RE.test(r) && !/(^|\/)\.\.?(\/|$|\?|#)/.test(r);

export function createPendingRouteStore(o: { ttlMs?: number; now?: () => number } = {}): PendingRouteStore {
  const now = o.now ?? Date.now;
  let held: { route: string; at: number } | null = null;
  const live = (): string | null => {
    if (!held) return null;
    if (o.ttlMs !== undefined && now() - held.at > o.ttlMs) { held = null; return null; }
    return held.route;
  };
  return {
    set(route) { if (route === null) { held = null; return true; } if (!isInAppRoute(route)) return false; held = { route, at: now() }; return true; },
    take() { const r = live(); held = null; return r; },
    peek: live,
    clear() { held = null; },
  };
}

/** Call whenever the session state changes (for example in a hook's effect). Signed in with a held route: navigates once and returns true. */
export function replayPendingRoute(o: { store: PendingRouteStore; signedIn: boolean; navigate: (route: string) => void }): boolean {
  if (!o.signedIn) return false;
  const r = o.store.take();
  if (!r) return false;
  o.navigate(r);
  return true;
}

/** Holds the target's route only when it needs a session. Returns whether something was held. */
export const holdForSignIn = (store: PendingRouteStore, target: { route: string; requiresSignIn: boolean }): boolean => (target.requiresSignIn ? store.set(target.route) : false);
