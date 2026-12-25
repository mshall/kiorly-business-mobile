import { createOperationRegistry } from "../classes";
import { OfflineError } from "../errors";
import { createOfflineQueue, type FlushResult, type OfflineQueue } from "../queue";
import type { ErrorClassification, QueuedOp } from "../types";
import { CashError } from "./errors";
import { canonicalJson } from "./canonical";
import { authorizeOfflineCashSale, buildCashIdempotencyKey, evaluateOfflineCashSale } from "./policy";
import {
  CASH_MOVEMENT_KIND, CASH_OFFLINE_OPERATION_KIND, CASH_QUEUE_STORAGE_KEY, CASH_SYNC_PATH_DEFAULT,
  type CashQueueBody, type CashSyncRequest, type CashSyncServerItem, type OfflineCashClientConfig, type ParkedCashSale,
} from "./types";

export const CASH_PRODUCT = "offline-cash";
export type CashQueuedOp = QueuedOp<string>;

export function createCashOperationRegistry() {
  return createOperationRegistry([
    { kind: CASH_OFFLINE_OPERATION_KIND, opClass: "D" },
    { kind: "payment.take", opClass: "E", category: "payment" },
  ]);
}

export class CashSyncConflictError extends Error {
  readonly isConflict = true;
  readonly code = "CASH_SYNC_CONFLICT";
  readonly details: { reasonCode: string; conflictId?: string; resolved: boolean };
  constructor(details: { reasonCode: string; conflictId?: string; resolved: boolean }) {
    super("CASH_SYNC_CONFLICT");
    this.name = "CashSyncConflictError";
    this.details = details;
  }
}

export function classifyCashSyncError(e: unknown): ErrorClassification {
  const x = (e && typeof e === "object" ? e : {}) as { isNetwork?: unknown; status?: unknown; code?: unknown; isConflict?: unknown; details?: unknown };
  if (x.isNetwork === true || x.status === 0 || x.status === 401) return { kind: "network" };
  if (x.isConflict === true || x.status === 409) return { kind: "conflict", code: typeof x.code === "string" ? x.code : "CASH_SYNC_CONFLICT", details: x.details ?? null };
  if (x.status === 429 || (typeof x.status === "number" && x.status >= 500)) return { kind: "retryable", message: typeof x.code === "string" ? x.code : "SERVER_ERROR" };
  return { kind: "rejected", message: typeof x.code === "string" ? x.code : "REJECTED" };
}

export function parkedCashSales(ops: readonly CashQueuedOp[]): ParkedCashSale[] {
  return ops
    .filter((o) => o.kind === CASH_OFFLINE_OPERATION_KIND && (o.status === "conflict" || o.status === "failed"))
    .map((o) => {
      const body = o.body as CashQueueBody;
      const st = (o.serverState ?? {}) as { reasonCode?: string; reason?: string; conflictId?: string; resolved?: boolean };
      const reasonCode = st.reasonCode ?? st.reason ?? o.error ?? "ERROR";
      return Object.freeze({
        id: o.id,
        provisionalReceiptRef: body.provisionalReceiptRef,
        totalMinor: body.totalMinor,
        currency: body.currency,
        createdAtIso: body.clientCreatedAt,
        status: o.status as "conflict" | "failed",
        reasonCode,
        final: st.resolved === true,
        ...(st.conflictId ? { conflictId: st.conflictId } : {}),
      });
    });
}

export function createOfflineCashClient(cfg: OfflineCashClientConfig) {
  if (!cfg.vault.encryptsAtRest) throw new CashError("CASH_VAULT_REQUIRED");
  const now = cfg.now ?? (() => new Date());
  const queue: OfflineQueue<string> = createOfflineQueue<string>({
    storage: cfg.storage,
    vault: cfg.vault,
    storageKey: cfg.storageKey ?? CASH_QUEUE_STORAGE_KEY,
    registry: createCashOperationRegistry(),
    classifyError: classifyCashSyncError,
    isEnabled: cfg.isEnabled,
    now,
  });

  async function enqueue(input: { readonly auth: Parameters<typeof authorizeOfflineCashSale>[0]; readonly sale: Parameters<typeof evaluateOfflineCashSale>[0]; readonly offlineBundleIds: ReadonlySet<string> }) {
    const { auth, sale, offlineBundleIds } = input;
    authorizeOfflineCashSale(auth, sale);
    const idempotencyKey = buildCashIdempotencyKey(sale);
    const receipt = evaluateOfflineCashSale(sale, offlineBundleIds, idempotencyKey);
    const body: CashQueueBody = Object.freeze({
      kind: CASH_MOVEMENT_KIND,
      tenantId: sale.tenantId,
      branchId: sale.branchId,
      shiftId: sale.shiftId,
      deviceId: sale.deviceId,
      localSaleId: sale.localSaleId,
      clientCreatedAt: sale.createdAtIso,
      currency: sale.currency,
      lines: Object.freeze(sale.lines.map((l) => Object.freeze({ itemId: l.itemId, quantity: l.quantity, unitPriceMinor: l.unitPriceMinor }))),
      payments: Object.freeze(sale.payments.map((p) => Object.freeze({ method: "CASH" as const, amountMinor: p.amountMinor }))),
      totalMinor: receipt.totalMinor,
      cashRetainedMinor: receipt.cashRetainedMinor,
      provisionalReceiptRef: receipt.receiptRef,
    });
    const all = await queue.loadQueue();
    const sameKey = all.filter((o) => o.idempotencyKey === idempotencyKey);
    if (sameKey.length) {
      const mine = sameKey.find((o) => o.owner === auth.actorId);
      if (!mine || canonicalJson(mine.body) !== canonicalJson(body)) throw new CashError("CASH_IDEMPOTENCY_PAYLOAD_MISMATCH");
      return Object.freeze({ op: mine, receipt, duplicate: true });
    }
    const op = await queue.enqueue({
      product: CASH_PRODUCT,
      owner: auth.actorId,
      method: "POST",
      path: cfg.syncPath ?? CASH_SYNC_PATH_DEFAULT,
      body,
      label: "cash.receipt.received",
      kind: CASH_OFFLINE_OPERATION_KIND,
      opClass: "D",
      idempotencyKey,
      clinical: true,
      resourceKey: `${encodeURIComponent(sale.tenantId)}|${encodeURIComponent(sale.localSaleId)}`,
    });
    return Object.freeze({ op, receipt, duplicate: false });
  }

  async function flush(opts: {
    readonly owner: string;
    readonly tenantId: string;
    readonly post: (req: CashSyncRequest) => Promise<{ results: readonly CashSyncServerItem[]; tenantId?: string }>;
    readonly onOutcome?: (ev: import("./types").CashSyncOutcomeEvent) => void;
  }): Promise<FlushResult> {
    if (!opts.owner || !opts.tenantId) throw new CashError("CASH_TENANT_MISMATCH");
    const defaultToSale = (body: CashQueueBody, idempotencyKey: string): Record<string, unknown> => {
      const toLine = cfg.toSyncLine ?? ((l: { readonly itemId: string; readonly quantity: number; readonly unitPriceMinor: number }) => ({ itemId: l.itemId, quantity: l.quantity }));
      return {
        idempotencyKey,
        clientCreatedAt: body.clientCreatedAt,
        currency: body.currency,
        lines: body.lines.map(toLine),
        totalMinor: body.totalMinor,
      };
    };
    return queue.flush({
      owner: opts.owner,
      send: async (op) => {
        const body = op.body as CashQueueBody;
        if (!body || body.tenantId !== opts.tenantId) throw Object.assign(new Error("CASH_TENANT_MISMATCH"), { status: 400, code: "CASH_TENANT_MISMATCH" });
        const r = await opts.post({ tenantId: opts.tenantId, branchId: body.branchId, sales: [(cfg.toSyncSale ?? defaultToSale)(body, op.idempotencyKey)] });
        if (!r || !Array.isArray(r.results)) throw Object.assign(new Error("CASH_SYNC_RESPONSE_INVALID"), { status: 502, code: "CASH_SYNC_RESPONSE_INVALID" });
        if (r.tenantId !== undefined && r.tenantId !== opts.tenantId) throw Object.assign(new Error("CASH_TENANT_MISMATCH"), { status: 400, code: "CASH_TENANT_MISMATCH" });
        const x = r.results.find((y) => y && y.idempotencyKey === op.idempotencyKey);
        if (!x) throw Object.assign(new Error("CASH_SYNC_NO_RESULT"), { status: 502, code: "CASH_SYNC_NO_RESULT" });
        if (x.tenantId !== undefined && x.tenantId !== opts.tenantId) throw Object.assign(new Error("CASH_TENANT_MISMATCH"), { status: 400, code: "CASH_TENANT_MISMATCH" });
        if (x.status === "APPLIED" || x.status === "DUPLICATE") {
          opts.onOutcome?.({
            outcome: x.status,
            tenantId: opts.tenantId,
            idempotencyKey: op.idempotencyKey,
            ...(x.saleId ? { serverSaleId: x.saleId } : {}),
            duplicate: x.status === "DUPLICATE",
            body,
            confirmedAtIso: now().toISOString(),
          });
          return x;
        }
        if (x.status === "CONFLICT") {
          throw new CashSyncConflictError({ reasonCode: x.reasonCode ?? x.reason ?? "CONFLICT", ...(x.conflictId ? { conflictId: x.conflictId } : {}), resolved: x.resolved === true });
        }
        throw Object.assign(new Error("CASH_SYNC_UNKNOWN_STATUS"), { status: 502, code: "CASH_SYNC_UNKNOWN_STATUS" });
      },
    });
  }

  async function parked(owner?: string): Promise<ParkedCashSale[]> {
    const ops = (await queue.loadQueue()).filter((o) => !owner || o.owner === owner);
    return parkedCashSales(ops);
  }

  return { queue, enqueue, flush, parked };
}

export type OfflineCashClient = ReturnType<typeof createOfflineCashClient>;
export { OfflineError };
