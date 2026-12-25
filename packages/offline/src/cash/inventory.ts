import { CashError } from "./errors";
import type { CashLineInput } from "./types";

export interface StockPosition {
  readonly itemId: string;
  readonly availableQty: number;
  readonly revision: string;
}

export interface InventoryDelta {
  readonly itemId: string;
  readonly deltaQty: number;
  readonly baseRevision: string;
  readonly localSaleId: string;
  readonly idempotencyKey: string;
}

export function planOfflineCashInventoryDeltas(
  sale: { readonly localSaleId: string; readonly idempotencyKey: string; readonly lines: readonly CashLineInput[] },
  positions: readonly StockPosition[],
  opts: { readonly allowNegativeProjection?: boolean } = {},
): readonly InventoryDelta[] {
  if (!sale.localSaleId || !sale.idempotencyKey || !sale.lines.length) throw new CashError("CASH_LINE_INVALID");
  const qtyByItem = new Map<string, { qty: number; base?: string }>();
  for (const l of sale.lines) {
    if (!l.itemId || !Number.isSafeInteger(l.quantity) || l.quantity <= 0) throw new CashError("CASH_LINE_INVALID");
    const prev = qtyByItem.get(l.itemId);
    const nextQty = (prev?.qty ?? 0) + l.quantity;
    if (!Number.isSafeInteger(nextQty)) throw new CashError("CASH_LINE_INVALID");
    if (prev?.base !== undefined && l.baseStockRevision !== undefined && prev.base !== l.baseStockRevision) throw new CashError("CASH_STOCK_REVISION_CONFLICT");
    qtyByItem.set(l.itemId, { qty: nextQty, base: prev?.base ?? l.baseStockRevision });
  }
  const out: InventoryDelta[] = [];
  for (const itemId of [...qtyByItem.keys()].sort()) {
    const matches = positions.filter((p) => p.itemId === itemId);
    if (matches.length !== 1) throw new CashError("CASH_STOCK_REVISION_CONFLICT");
    const pos = matches[0];
    if (!Number.isSafeInteger(pos.availableQty) || pos.availableQty < 0 || !pos.revision) throw new CashError("CASH_STOCK_REVISION_CONFLICT");
    const entry = qtyByItem.get(itemId)!;
    if (entry.base !== undefined && entry.base !== pos.revision) throw new CashError("CASH_STOCK_REVISION_CONFLICT");
    const deltaQty = -entry.qty;
    if (!opts.allowNegativeProjection && pos.availableQty + deltaQty < 0) throw new CashError("CASH_STOCK_INSUFFICIENT");
    out.push(Object.freeze({ itemId, deltaQty, baseRevision: pos.revision, localSaleId: sale.localSaleId, idempotencyKey: sale.idempotencyKey }));
  }
  return Object.freeze(out);
}

export function applyLocalInventoryDeltas(positions: readonly StockPosition[], deltas: readonly InventoryDelta[], nextRevision: string): readonly StockPosition[] {
  if (!nextRevision) throw new CashError("CASH_STOCK_REVISION_CONFLICT");
  const byItem = new Map<string, number>();
  for (const d of deltas) byItem.set(d.itemId, (byItem.get(d.itemId) ?? 0) + d.deltaQty);
  return Object.freeze(positions.map((p) => {
    const d = byItem.get(p.itemId);
    if (d === undefined) return p;
    const nextQty = p.availableQty + d;
    if (!Number.isSafeInteger(nextQty)) throw new CashError("CASH_STOCK_INSUFFICIENT");
    return Object.freeze({ itemId: p.itemId, availableQty: nextQty, revision: nextRevision });
  }));
}

export type InventoryConflictResolution =
  | { readonly action: "REBASE_WITH_MANAGER_APPROVAL"; readonly reasonCode: "MANAGER_APPROVED_REBASE"; readonly delta: InventoryDelta }
  | { readonly action: "PARK_FOR_MANAGER"; readonly reasonCode: "INSUFFICIENT_STOCK" | "SERVER_REVISION_CHANGED" };

export function resolveServerInventoryConflict(input: {
  readonly itemId: string;
  readonly serverAvailableQty: number;
  readonly requestedDeltaQty: number;
  readonly serverRevision: string;
  readonly managerApproverId?: string;
  readonly localSaleId: string;
  readonly idempotencyKey: string;
}): InventoryConflictResolution {
  if (!Number.isSafeInteger(input.serverAvailableQty) || !Number.isSafeInteger(input.requestedDeltaQty) || input.requestedDeltaQty >= 0 || !input.serverRevision) {
    throw new CashError("CASH_LINE_INVALID");
  }
  const after = input.serverAvailableQty + input.requestedDeltaQty;
  if (input.managerApproverId && input.managerApproverId.trim().length > 0 && after >= 0) {
    return Object.freeze({
      action: "REBASE_WITH_MANAGER_APPROVAL",
      reasonCode: "MANAGER_APPROVED_REBASE",
      delta: Object.freeze({ itemId: input.itemId, deltaQty: input.requestedDeltaQty, baseRevision: input.serverRevision, localSaleId: input.localSaleId, idempotencyKey: input.idempotencyKey }),
    });
  }
  return Object.freeze({ action: "PARK_FOR_MANAGER", reasonCode: after < 0 ? "INSUFFICIENT_STOCK" : "SERVER_REVISION_CHANGED" });
}
