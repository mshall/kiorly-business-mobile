/**
 * OS background replay behind a port. iOS BGTaskScheduler and Android WorkManager (for example through an Expo background-task module) are DEVICE claims:
 * this package ships the port, the scheduling logic and fakes only. No adapter here has run on a device (UNVERIFIED); the OS decides if and when a task runs.
 */
import type { DrainSummary, SyncEngineLike } from "./background-types";

export type BackgroundResult = "NEW_DATA" | "NO_DATA" | "FAILED";
export interface BackgroundTaskSpec {
  readonly id: string;
  /** Requested minimum gap between runs, in minutes. The OS may run less often; platforms enforce their own floor (commonly 15). */
  readonly minimumIntervalMinutes: number;
  readonly requiresNetwork: true;
}
export interface BackgroundRunContext {
  /** Time the app may use for this run, in milliseconds (best effort; the port documents where the number comes from). */
  readonly budgetMs: number;
  /** true once the OS has asked the task to stop. */
  expired(): boolean;
}
export interface BackgroundTaskPort {
  /** NONE: this runtime cannot run background tasks (web, Expo Go, a simulator): foreground triggers only. BEST_EFFORT: the OS may run the task. There is no stronger claim. */
  readonly capability: "NONE" | "BEST_EFFORT";
  register(spec: BackgroundTaskSpec, handler: (ctx: BackgroundRunContext) => Promise<BackgroundResult>): Promise<void>;
  unregister(taskId: string): Promise<void>;
}

export type BackgroundSyncState = "registered" | "unregistered" | "unsupported" | "disabled";

export const DEFAULT_BACKGROUND_TASK_ID = "kiorly-sync";
const SAFETY_MARGIN_MS = 3_000;

export function createBackgroundSync(opts: {
  port: BackgroundTaskPort;
  engine: SyncEngineLike;
  /** Kill switch `kuxf.sync`. false: the task is unregistered and a run that still happens does nothing. */
  isEnabled?: () => boolean;
  taskId?: string;
  minimumIntervalMinutes?: number;
}): { reconcile(): Promise<BackgroundSyncState>; state(): BackgroundSyncState } {
  const id = opts.taskId ?? DEFAULT_BACKGROUND_TASK_ID;
  const enabled = () => { try { return opts.isEnabled ? opts.isEnabled() !== false : true; } catch { return true; } };
  let current: BackgroundSyncState = "unregistered";

  const handler = async (ctx: BackgroundRunContext): Promise<BackgroundResult> => {
    if (!enabled()) return "NO_DATA";
    let s: DrainSummary;
    try { s = await opts.engine.drain({ reason: "background", deadlineMs: Math.max(0, ctx.budgetMs - SAFETY_MARGIN_MS), shouldStop: () => ctx.expired() }); }
    catch { return "FAILED"; }
    if (s.state === "error" || s.failed > 0) return "FAILED";
    return s.sent > 0 ? "NEW_DATA" : "NO_DATA";
  };

  return {
    state: () => current,
    async reconcile() {
      if (opts.port.capability === "NONE") return (current = "unsupported");
      if (!enabled()) {
        try { await opts.port.unregister(id); } catch { /* nothing to remove */ }
        return (current = "disabled");
      }
      if (current === "registered") return current;
      try {
        await opts.port.register({ id, minimumIntervalMinutes: Math.max(1, opts.minimumIntervalMinutes ?? 15), requiresNetwork: true }, handler);
        return (current = "registered");
      } catch { return (current = "unregistered"); }
    },
  };
}
