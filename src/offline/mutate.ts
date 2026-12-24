import { api, request, type Method } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { Product } from "@/api/products";
import { enqueue, flush, getQueue, loadQueue, uid, type Precondition } from "./queue";
import { markOnline } from "./network";
import { OfflineError } from "@kiorly/offline";

export interface MutateOpts {
  label: string;
  owner: string;
  /** Safe to defer while offline. Money / dispensing / sign-off paths stay online-only (Docs/OFFLINE_SYNC.md). */
  queueable?: boolean;
  precondition?: Precondition;
  idempotencyKey?: string;
  /** S14: queue after this op (never sent before it). */
  after?: string;
  /** S14: clinical write (see QueuedOp.clinical). */
  clinical?: boolean;
  /** Registered operation kind (for example the stock-count write). */
  kind?: string;
  /** Ops of one owner with the same key replay in order and never overtake a parked one. */
  resourceKey?: string;
}
export type MutateResult<T> = { queued: false; data: T } | { queued: true; opId: string };

/** Send now; if the device is offline and the write is queueable, persist it and report `queued`. */
export async function mutate<T = unknown>(product: Product, method: Method, path: string, body: unknown, o: MutateOpts): Promise<MutateResult<T>> {
  const idempotencyKey = o.idempotencyKey ?? uid() + uid();
  const extra = { ...(o.after ? { after: o.after } : {}), ...(o.clinical ? { clinical: true } : {}), ...(o.kind ? { kind: o.kind } : {}), ...(o.resourceKey ? { resourceKey: o.resourceKey } : {}) };
  if (o.after && o.queueable) {
    // its prerequisite is still waiting: this one must not overtake it, even if the network is back for a moment
    await loadQueue();
    if (getQueue().some((x) => x.id === o.after)) { const op = await enqueue({ product, owner: o.owner, method, path, body, label: o.label, precondition: o.precondition, idempotencyKey, ...extra }); return { queued: true, opId: op.id }; }
  }
  try {
    const data = await request<T>(product, method, path, { body: body ?? {}, idempotencyKey });
    markOnline(true);
    return { queued: false, data };
  } catch (e) {
    if (e instanceof ApiError && e.isNetwork) {
      markOnline(false);
      if (o.queueable) {
        try {
          const op = await enqueue({ product, owner: o.owner, method, path, body, label: o.label, precondition: o.precondition, idempotencyKey, ...extra });
          return { queued: true, opId: op.id };
        } catch (q) {
          if (q instanceof OfflineError && q.code === "OFFLINE_DISABLED") throw e; // kill switch kuxf.offline is OFF: behave as online-only, the caller sees the network error
          throw q;
        }
      }
    }
    throw e;
  }
}

/** Production transport + reader for flush(). */
export const syncNow = (owner: string) => flush({
  owner,
  send: (op) => request(op.product, op.method, op.path, { body: op.body ?? {}, idempotencyKey: op.idempotencyKey }),
  read: (product, path) => api.get<Record<string, unknown>>(product, path),
});
