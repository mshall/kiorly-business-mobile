import type { LockController } from "../lock/controller";
import type { StepUpGrantStore } from "./grant";

/** Drop every step-up grant when the lock engages or the lock status changes: a locked or re-opened app must step up again. Returns the unsubscribe function. */
export function bindGrantsToLock(store: StepUpGrantStore, lock: Pick<LockController, "subscribe">): () => void {
  let last: string | null = null;
  return lock.subscribe((s) => { if (s.status === "LOCKED" || (last !== null && s.status !== last)) store.clear(); last = s.status; });
}
