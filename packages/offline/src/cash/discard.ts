import { CashError } from "./errors";
import { CASH_TOMBSTONE_STORAGE_KEY, type CashQueueBody, type KeyValueStore, type VaultPort } from "./types";
import type { OfflineCashClient } from "./sync";

export interface CashDiscardTombstone {
  readonly tenantId: string;
  readonly owner: string;
  readonly idempotencyKey: string;
  readonly discardedAtIso: string;
  readonly reasonCode: string;
  readonly confirmed: boolean;
  readonly body: CashQueueBody;
}

function checkScope(tenantId: string, owner: string): void {
  if (!tenantId || !owner) throw new CashError("CASH_TENANT_MISMATCH");
}

export function createCashTombstoneStore(cfg: { readonly storage: KeyValueStore; readonly vault: VaultPort; readonly storageKey?: string }) {
  const KEY = cfg.storageKey ?? CASH_TOMBSTONE_STORAGE_KEY;
  const readAll = async (): Promise<CashDiscardTombstone[]> => {
    const raw = await cfg.storage.get(KEY);
    if (!raw) return [];
    const text = await cfg.vault.open(raw);
    if (text === null) throw new CashError("CASH_VAULT_REQUIRED");
    try {
      const parsed = JSON.parse(text) as unknown;
      return Array.isArray(parsed) ? (parsed as CashDiscardTombstone[]) : [];
    } catch {
      return [];
    }
  };
  const writeAll = async (all: readonly CashDiscardTombstone[]): Promise<void> => {
    if (!cfg.vault.encryptsAtRest) throw new CashError("CASH_VAULT_REQUIRED");
    if (!all.length) { await cfg.storage.remove(KEY); return; }
    await cfg.storage.set(KEY, await cfg.vault.seal(JSON.stringify(all)));
  };
  return {
    async list(scope: { readonly tenantId: string; readonly owner: string }): Promise<CashDiscardTombstone[]> {
      checkScope(scope.tenantId, scope.owner);
      return (await readAll()).filter((t) => t.tenantId === scope.tenantId && t.owner === scope.owner);
    },
    async put(t: CashDiscardTombstone): Promise<void> {
      checkScope(t.tenantId, t.owner);
      const all = (await readAll()).filter((x) => !(x.tenantId === t.tenantId && x.owner === t.owner && x.idempotencyKey === t.idempotencyKey));
      await writeAll([...all, t]);
    },
    async remove(scope: { readonly tenantId: string; readonly owner: string; readonly idempotencyKey: string }): Promise<void> {
      checkScope(scope.tenantId, scope.owner);
      await writeAll((await readAll()).filter((x) => !(x.tenantId === scope.tenantId && x.owner === scope.owner && x.idempotencyKey === scope.idempotencyKey)));
    },
  };
}
export type CashTombstoneStore = ReturnType<typeof createCashTombstoneStore>;

export async function discardFailedOfflineCashSale(
  client: OfflineCashClient,
  tombstones: CashTombstoneStore,
  args: {
    readonly tenantId: string;
    readonly owner: string;
    readonly opId: string;
    readonly reasonCode: string;
    readonly postDiscard: (req: { readonly tenantId: string; readonly branchId: string; readonly idempotencyKey: string; readonly reasonCode: string }) => Promise<{ readonly discarded: boolean }>;
    readonly discardedAtIso?: string;
  },
): Promise<CashDiscardTombstone> {
  checkScope(args.tenantId, args.owner);
  if (!/^[A-Z0-9_]{1,64}$/.test(args.reasonCode)) throw new CashError("CASH_AUDIT_INVALID");
  const ops = await client.queue.loadQueue();
  const op = ops.find((o) => o.id === args.opId && o.owner === args.owner && (o.body as CashQueueBody | undefined)?.tenantId === args.tenantId);
  if (!op) throw new CashError("CASH_DISCARD_NOT_FOUND");
  if (op.status !== "failed") throw new CashError("CASH_DISCARD_NOT_FAILED");

  const tomb: CashDiscardTombstone = {
    tenantId: args.tenantId,
    owner: args.owner,
    idempotencyKey: op.idempotencyKey,
    discardedAtIso: args.discardedAtIso ?? new Date().toISOString(),
    reasonCode: args.reasonCode,
    confirmed: false,
    body: op.body as CashQueueBody,
  };
  await tombstones.put(tomb);
  try {
    const r = await args.postDiscard({ tenantId: args.tenantId, branchId: tomb.body.branchId, idempotencyKey: tomb.idempotencyKey, reasonCode: tomb.reasonCode });
    if (r?.discarded !== true) throw new CashError("CASH_DISCARD_UNCONFIRMED");
  } catch (e) {
    await tombstones.remove({ tenantId: args.tenantId, owner: args.owner, idempotencyKey: tomb.idempotencyKey }).catch(() => undefined);
    throw e;
  }
  const confirmed: CashDiscardTombstone = { ...tomb, confirmed: true };
  await tombstones.put(confirmed);
  await client.queue.resolve(op.id, "discard", { confirmClinical: true });
  return confirmed;
}

export async function reportCashDiscardTombstones(
  tombstones: CashTombstoneStore,
  args: {
    readonly tenantId: string;
    readonly owner: string;
    readonly postReport: (req: { readonly tenantId: string; readonly branchId: string; readonly discardedKeys: readonly string[] }) => Promise<{ readonly discardAcks?: readonly { readonly idempotencyKey: string; readonly acknowledged: boolean }[]; readonly tenantId?: string }>;
  },
): Promise<number> {
  checkScope(args.tenantId, args.owner);
  const mine = (await tombstones.list({ tenantId: args.tenantId, owner: args.owner })).filter((t) => t.confirmed);
  const byBranch = new Map<string, CashDiscardTombstone[]>();
  for (const t of mine) {
    const list = byBranch.get(t.body.branchId) ?? [];
    list.push(t);
    byBranch.set(t.body.branchId, list);
  }
  let dropped = 0;
  for (const [branchId, group] of byBranch) {
    const r = await args.postReport({ tenantId: args.tenantId, branchId, discardedKeys: group.map((t) => t.idempotencyKey) });
    if (r.tenantId !== undefined && r.tenantId !== args.tenantId) continue;
    const ok = new Set((r.discardAcks ?? []).filter((a) => a && a.acknowledged === true).map((a) => a.idempotencyKey));
    for (const t of group) {
      if (ok.has(t.idempotencyKey)) {
        await tombstones.remove({ tenantId: t.tenantId, owner: t.owner, idempotencyKey: t.idempotencyKey });
        dropped++;
      }
    }
  }
  return dropped;
}
