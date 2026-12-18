// V4-C (07): workspace-switch guard for state that is NOT in react-query (drafts, notification badges, pending actions, ad-hoc fetches).
// A scope is user + product + organisation + branch. Switching scope aborts in-flight requests, drops scoped state, and makes every late result from the old scope
// unacceptable. The server still authorises every request: this only stops the app from showing or saving an old context's data in the new one.
export interface Scope { userId: string; product: string; orgId: string; branchId?: string | null }
export const scopeKey = (s: Scope): string => [s.userId, s.product, s.orgId, s.branchId ?? "-"].map((p) => encodeURIComponent(p)).join("|");
export interface Ticket { readonly key: string; readonly epoch: number; readonly signal: AbortSignal }

export class ScopeGuard {
  private epoch = 0;
  private scope: Scope | null = null;
  private ctl = new AbortController();
  private readonly dropped = new Set<(oldKey: string | null) => void>();
  /** Register a cleaner (cache, drafts, badge store); it is called with the old scope key on every switch and on sign-out. */
  onSwitch(fn: (oldKey: string | null) => void): () => void { this.dropped.add(fn); return () => { this.dropped.delete(fn); }; }
  current(): Scope | null { return this.scope; }
  switchTo(next: Scope | null): void {
    const old = this.scope ? scopeKey(this.scope) : null;
    if ((next ? scopeKey(next) : null) === old) return;
    this.ctl.abort();
    this.ctl = new AbortController();
    this.epoch += 1;
    this.scope = next;
    for (const fn of this.dropped) fn(old);
  }
  /** Take a ticket before a scoped request; send `signal` with it. Throws when no scope is active (no request without a context). */
  begin(): Ticket {
    if (!this.scope) throw new Error("no active scope");
    return { key: scopeKey(this.scope), epoch: this.epoch, signal: this.ctl.signal };
  }
  isCurrent(t: Ticket): boolean { return !!this.scope && t.epoch === this.epoch && t.key === scopeKey(this.scope) && !t.signal.aborted; }
  /** Late results from an old scope resolve to `undefined`, never to data. */
  accept<T>(t: Ticket, result: T): T | undefined { return this.isCurrent(t) ? result : undefined; }
}

/** Namespaced key for anything persisted per scope, so a draft written in one tenant can never be read in another. */
export const scoped = (s: Scope, name: string): string => `${scopeKey(s)}::${name}`;
