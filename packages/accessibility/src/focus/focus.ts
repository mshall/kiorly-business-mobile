export type FocusMove = "next" | "prev" | "first" | "last";

/** Index of the next focus target in a list of `count` items, or -1 when there is none. An unset or out of range `current` starts from the edge. */
export function nextFocusIndex(current: number, count: number, move: FocusMove, opts: { wrap?: boolean } = {}): number {
  if (!Number.isFinite(count) || count <= 0) return -1;
  const wrap = opts.wrap !== false;
  const last = Math.floor(count) - 1;
  if (move === "first") return 0;
  if (move === "last") return last;
  const known = Number.isInteger(current) && current >= 0 && current <= last;
  if (!known) return move === "next" ? 0 : last;
  if (move === "next") return current < last ? current + 1 : wrap ? 0 : last;
  return current > 0 ? current - 1 : wrap ? last : 0;
}

export interface FocusScopeEntry { readonly scope: string; readonly restoreTo: string | undefined }
export interface FocusScopeStack {
  /** `false` when the stack is at its depth bound. Pushing the active scope again changes nothing. */
  push(scope: string, restoreTo?: string): boolean;
  /** Closes the top scope; the caller moves focus to `restoreTo` (SC 2.4.3 focus order after a dialog or sheet closes). */
  pop(): FocusScopeEntry | undefined;
  /** Closes a scope that is not on top (a screen closed out of order). */
  remove(scope: string): FocusScopeEntry | undefined;
  active(): string | undefined;
  depth(): number;
}

export function createFocusScopeStack(opts: { maxDepth?: number } = {}): FocusScopeStack {
  const maxDepth = Math.max(1, Math.floor(opts.maxDepth ?? 8));
  const stack: FocusScopeEntry[] = [];
  return {
    push(scope, restoreTo) {
      if (stack.length && stack[stack.length - 1]!.scope === scope) return true;
      if (stack.length >= maxDepth) return false;
      stack.push({ scope, restoreTo });
      return true;
    },
    pop: () => stack.pop(),
    remove(scope) {
      const i = stack.findIndex((e) => e.scope === scope);
      return i >= 0 ? stack.splice(i, 1)[0] : undefined;
    },
    active: () => stack[stack.length - 1]?.scope,
    depth: () => stack.length,
  };
}
