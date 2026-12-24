// KUXF-05b POLICY-02: resolving a parked stock-count conflict. The package's keepMine only strips top-level guard fields, which would replay the same stale base and park again,
// so "keep my count" is built from the queue's public calls: queue the same counts with the base moved to the server's current value, then remove the parked one.
// The new op is queued FIRST (it waits behind the parked one through the shared resource key), so a failure in between leaves both visible and nothing lost.
import { enqueue, resolve, type QueuedOp } from "./queue";
import { countResourceKey, rebaseCountBody } from "@/modules/pharmacy/lib";

export const COUNT_KIND = "pharmacy.count.lines" as const;
export const isCountOp = (op: Pick<QueuedOp, "kind" | "status">) => op.kind === COUNT_KIND && op.status === "conflict";

/** Returns false (and changes nothing) when the op is not a parked stock-count write. */
export async function keepMyCount(op: QueuedOp): Promise<boolean> {
  if (!isCountOp(op)) return false;
  const id = /\/inventory\/counts\/([^/]+)\/lines$/.exec(op.path)?.[1];
  await enqueue({ product: op.product, owner: op.owner, method: op.method, path: op.path, body: rebaseCountBody(op.body, op.serverState), label: op.label, kind: COUNT_KIND, clinical: true, resourceKey: op.resourceKey ?? (id ? countResourceKey(id) : undefined) });
  return resolve(op.id, "discard", { confirmClinical: true });
}
