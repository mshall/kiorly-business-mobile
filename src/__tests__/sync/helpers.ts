import { createOfflineQueue } from "../../../packages/offline/src";
import type { OfflineQueue } from "../../../packages/offline/src";
import { createMemoryStorage, createTestVault } from "../../../packages/offline/src/testing";
import { decideRetry } from "../../../packages/network-adaptation/src";
import { createSyncEngine } from "../../../packages/sync/src";
import type { SyncEngineConfig, SyncEvent, SyncStatus, SyncLane } from "../../../packages/sync/src";
import { createFakeNetwork, createFakeServer, createFakeTransport, createManualTimer } from "../../../packages/sync/src/testing";
import type { FakeServer, Fault } from "../../../packages/sync/src/testing";
import type { SyncRequest } from "../../../packages/sync/src";

export const OWNER = "nurse@x.test";
export const tick = () => new Promise<void>((r) => setTimeout(r, 0));
/** Lets queued microtasks and storage promises finish; engine timers are manual so this never waits on them. */
export async function settle(n = 25) { for (let i = 0; i < n; i++) await tick(); }
export const op = (path: string, over: Record<string, unknown> = {}) => ({ product: "clinic", owner: OWNER, method: "POST" as const, path, body: { v: path }, label: `L ${path}`, ...over });

export interface RigOptions {
  storage?: ReturnType<typeof createMemoryStorage>;
  server?: FakeServer;
  fault?: (req: SyncRequest, n: number) => Fault | undefined;
  beforeSend?: (req: SyncRequest) => Promise<void>;
  timer?: ReturnType<typeof createManualTimer>;
  engine?: Partial<SyncEngineConfig>;
  queueMaxAttempts?: number;
  withRead?: boolean;
}
export function makeRig(o: RigOptions = {}) {
  const storage = o.storage ?? createMemoryStorage();
  const vault = createTestVault();
  const timer = o.timer ?? createManualTimer();
  const queue = createOfflineQueue({ storage, vault, defaultClass: "D", maxAttempts: o.queueMaxAttempts ?? 6, now: () => new Date(timer.nowMs()) });
  const server = o.server ?? createFakeServer();
  const transport = createFakeTransport(server, { fault: o.fault, beforeSend: o.beforeSend });
  const network = createFakeNetwork();
  const events: SyncEvent[] = []; const statuses: SyncStatus[] = [];
  const lane: SyncLane = { id: "main", queue };
  const engine = createSyncEngine({
    lanes: [lane], owners: () => [OWNER], network, decideRetry, timer, now: timer.nowMs, random: () => 0.5, onEvent: (e) => events.push(e),
    transport: o.withRead === false ? { send: transport.send } : transport, ...o.engine,
  });
  engine.subscribe((s) => statuses.push(s));
  return { storage, vault, timer, queue, server, transport, network, events, statuses, engine, lane };
}
export type Rig = ReturnType<typeof makeRig>;
export type RealQueue = OfflineQueue<string>;
export async function drainAndSettle(rig: Rig) { const r = await rig.engine.drain(); await settle(); return r; }
