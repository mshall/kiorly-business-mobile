import { budgetFor, isDataSaver, STATIC_BUDGET, type DataPreference, type TransferBudget } from "./budgets";
import { classifyConnection } from "./classify";
import { ThroughputEstimator } from "./estimator";
import { sanitizeSignal } from "./sanitize";
import { UNKNOWN_SIGNAL, type ConnectionClass, type NetworkSignalPort, type RawNetworkSignal, type Unsubscribe } from "./types";

export type SnapshotSource = "DISABLED" | "NO_SIGNAL" | "PLATFORM" | "MEASURED";

export interface AdaptationSnapshot {
  /** false: the kill switch is off; the budget is STATIC_BUDGET and the class is UNKNOWN. */
  readonly enabled: boolean;
  readonly connection: ConnectionClass;
  readonly dataSaver: boolean;
  readonly metered: boolean | null;
  readonly budget: TransferBudget;
  readonly source: SnapshotSource;
}

export interface NetworkAdaptationOptions {
  readonly port: NetworkSignalPort;
  /** Kill switch lookup, see `isNetworkAdaptationEnabled`. Default: enabled. */
  readonly isEnabled?: () => boolean;
  readonly preference?: () => DataPreference;
  readonly estimator?: ThroughputEstimator;
}

export interface NetworkAdaptation {
  /** Current verdict. Starts the port subscription on first use (lazy). Never throws. */
  snapshot(): AdaptationSnapshot;
  /** Called only when the snapshot changes. Returns an unsubscribe. */
  subscribe(listener: (s: AdaptationSnapshot) => void): Unsubscribe;
  /** Feed a finished transfer so measurements can refine the class. Sizes and times only. */
  recordTransfer(t: { readonly bytes: number; readonly ms: number; readonly ok: boolean }): void;
  /** Re-read the kill switch and the preference after either changed. */
  refresh(): void;
  dispose(): void;
}

const DISABLED: AdaptationSnapshot = Object.freeze({ enabled: false, connection: "UNKNOWN", dataSaver: false, metered: null, budget: STATIC_BUDGET, source: "DISABLED" });

const hasInformation = (s: RawNetworkSignal) => Object.values(s).some((v) => v !== null && v !== undefined);

const same = (a: AdaptationSnapshot, b: AdaptationSnapshot) =>
  a.enabled === b.enabled && a.connection === b.connection && a.dataSaver === b.dataSaver && a.metered === b.metered && a.source === b.source;

export function createNetworkAdaptation(opts: NetworkAdaptationOptions): NetworkAdaptation {
  const estimator = opts.estimator ?? new ThroughputEstimator();
  const listeners = new Set<(s: AdaptationSnapshot) => void>();
  let signal: RawNetworkSignal = UNKNOWN_SIGNAL;
  let unsubscribePort: Unsubscribe | null = null;
  let current: AdaptationSnapshot | null = null;
  let disposed = false;

  const enabled = () => { try { return opts.isEnabled ? opts.isEnabled() !== false : true; } catch { return true; } };
  const preference = (): DataPreference => { try { const p = opts.preference?.(); return p === "DATA_SAVER" || p === "FULL" ? p : "AUTO"; } catch { return "AUTO"; } };

  const compute = (): AdaptationSnapshot => {
    if (!enabled()) return DISABLED;
    const measured = estimator.kbps();
    const connection = classifyConnection(signal, measured);
    const input = { connection, saveData: signal.saveData ?? null, metered: signal.metered ?? null, preference: preference() };
    const source: SnapshotSource = measured !== null && connection !== "OFFLINE" ? "MEASURED" : hasInformation(signal) ? "PLATFORM" : "NO_SIGNAL";
    return { enabled: true, connection, dataSaver: isDataSaver(input), metered: signal.metered ?? null, budget: budgetFor(input), source };
  };

  const update = () => {
    if (disposed) return;
    const next = compute();
    if (current && same(current, next)) return;
    current = next;
    for (const l of [...listeners]) { try { l(next); } catch { /* a listener must not break the others */ } }
  };

  const start = () => {
    if (unsubscribePort || disposed || !enabled()) return;
    try {
      signal = sanitizeSignal(opts.port.read());
      unsubscribePort = opts.port.subscribe((s) => { signal = sanitizeSignal(s); update(); });
    } catch { signal = UNKNOWN_SIGNAL; } // a broken port is UNKNOWN, not FAST and not an error for the caller
  };

  return {
    snapshot() { start(); if (!current) current = compute(); return current; },
    subscribe(l) { start(); if (!current) current = compute(); listeners.add(l); return () => { listeners.delete(l); }; },
    recordTransfer(t) { start(); if (t.ok && estimator.record({ bytes: t.bytes, ms: t.ms })) update(); },
    refresh() { start(); update(); },
    dispose() { disposed = true; listeners.clear(); try { unsubscribePort?.(); } catch { /* ignore */ } unsubscribePort = null; },
  };
}
