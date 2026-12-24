import type { DraftStore } from "./drafts";
import type { OfflineQueue } from "./queue";
import type { ReadCache } from "./read-cache";

export interface SignOutPurgeInput<P extends string = string> {
  cache?: ReadCache;
  queue?: OfflineQueue<P>;
  drafts?: DraftStore<P>;
  /** The product session that ended (omit for every product). */
  product?: P;
  owner?: string;
  /**
   * Also delete this person's unsent queued writes and drafts for the product. Default false: the class A cache is always purged, but unsent clinical work is only
   * deleted after the screen warned the person with the counts (`unsentCount`) and they agreed.
   */
  includeUnsent?: boolean;
}
export interface SignOutPurgeResult { cachePurged: boolean; unsentOps: number; unsentDrafts: number }

/** Sign-out: purge class A caches (never throws), optionally the unsent work, and report what is still on the device. */
export async function purgeAtSignOut<P extends string = string>(i: SignOutPurgeInput<P>): Promise<SignOutPurgeResult> {
  let cachePurged = false;
  if (i.cache) { await i.cache.clear(i.product); cachePurged = true; }
  if (i.includeUnsent && i.owner) {
    if (i.queue) await i.queue.clearOwner(i.owner, i.product);
    if (i.drafts) await i.drafts.clearOwner(i.owner, i.product);
  }
  return {
    cachePurged,
    unsentOps: i.queue && i.owner && i.product ? i.queue.unsentCount(i.owner, i.product) : i.queue && i.owner ? i.queue.getQueue().filter((o) => o.owner === i.owner).length : 0,
    unsentDrafts: i.drafts && i.owner ? i.drafts.unsentCount(i.owner, i.product) : 0,
  };
}
