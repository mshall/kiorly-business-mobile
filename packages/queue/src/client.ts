import { computeBackoffDelay } from "./backoff";
import { deriveView, isValidQueueBoard, withFreshness } from "./board";
import { unsupported } from "./errors";
import { QUEUE_STATES } from "./types";
import type {
  BackoffPolicy, ChannelKind, ConnectionState, QueueBoard, QueueCachePort, QueueSnapshot, QueueView, TimerPort, Unsupported, Watch,
} from "./types";

const CACHE_PREFIX = "kuxf.queue.view:";
const CHANNEL_ORDER: Record<ChannelKind, number> = { push: 0, sse: 1, poll: 2 };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseCachedView(raw: string | null): QueueView | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v)) return null;
    if (typeof v.ticketLabel !== "string" || typeof v.state !== "string" || !(QUEUE_STATES as readonly string[]).includes(v.state)) return null;
    if (typeof v.asOf !== "string" || !Number.isFinite(Date.parse(v.asOf))) return null;
    if (v.position !== null && !(Number.isInteger(v.position) && (v.position as number) >= 1)) return null;
    if (v.freshness !== "live" && v.freshness !== "stale" && v.freshness !== "offline") return null;
    if (v.estimatedWaitMinutes !== null && !(typeof v.estimatedWaitMinutes === "number" && Number.isFinite(v.estimatedWaitMinutes))) return null;
    if (v.station !== null && typeof v.station !== "string") return null;
    return {
      ticketLabel: v.ticketLabel,
      state: v.state as QueueView["state"],
      position: v.position as number | null,
      estimatedWaitMinutes: v.estimatedWaitMinutes as number | null,
      station: v.station as string | null,
      asOf: v.asOf,
      freshness: v.freshness,
    };
  } catch {
    return null;
  }
}

export function createQueueClient(config: {
  readonly transports: readonly { readonly kind: string; subscribe(ticketId: string, onUpdate: (board: QueueBoard) => void, onFailure: () => void): () => void }[];
  readonly killSwitch: () => boolean;
  readonly backoff: BackoffPolicy;
  readonly timer: TimerPort;
  readonly cache?: QueueCachePort;
  readonly staleAfterSeconds?: number;
}): { watch(ticketId: string): Watch | Unsupported; clearCachedView(ticketId: string): void } {
  const channels = config.transports
    .filter((t): t is (typeof config.transports)[number] & { kind: ChannelKind } => t.kind === "push" || t.kind === "sse" || t.kind === "poll")
    .slice()
    .sort((a, b) => CHANNEL_ORDER[a.kind] - CHANNEL_ORDER[b.kind]);

  const staleAfterSeconds = config.staleAfterSeconds ?? 30;
  const cacheKey = (ticketId: string) => `${CACHE_PREFIX}${ticketId}`;
  const policy = config.backoff;

  const readCache = (ticketId: string): QueueView | null => {
    if (!config.cache) return null;
    try {
      return parseCachedView(config.cache.read(cacheKey(ticketId)));
    } catch {
      return null;
    }
  };

  const writeCache = (ticketId: string, view: QueueView): void => {
    if (!config.cache) return;
    try {
      config.cache.write(cacheKey(ticketId), JSON.stringify(view));
    } catch {
      // cache write failures never block live updates
    }
  };

  return {
    clearCachedView(ticketId: string): void {
      if (!config.cache?.remove) return;
      try {
        config.cache.remove(cacheKey(ticketId));
      } catch {
        // best-effort cache removal
      }
    },

    watch(ticketId: string): Watch | Unsupported {
      if (safeKill(config.killSwitch)) return unsupported("kill_switch");
      if (channels.length === 0) return unsupported("transport_unavailable");

      let closed = false;
      let gen = 0;
      let activeUnsub: (() => void) | null = null;
      let timerHandle: unknown = null;
      let hasTimer = false;
      let channelCursor = 0;
      let stepAttempt = 1;
      let reconnectRound = 0;
      const maxRounds = Math.max(1, policy.maxAttempts);
      let connection: ConnectionState = "connecting";
      let channel: ChannelKind | null = null;
      let frontDeskNotice = false;
      let lastView: QueueView | null = readCache(ticketId);
      let lastAsOfMs: number | null = lastView ? Date.parse(lastView.asOf) : null;
      let lastBoardJson: string | null = null;
      let recovering = false;
      const listeners = new Set<() => void>();

      const notify = () => {
        for (const fn of [...listeners]) {
          try { fn(); } catch { /* listener errors isolated */ }
        }
      };

      const clearWatchTimer = () => {
        if (hasTimer) {
          try { config.timer.clearTimer(timerHandle); } catch { /* timer port clear best-effort */ }
          hasTimer = false;
          timerHandle = null;
        }
      };

      const unsubscribeActive = () => {
        const fn = activeUnsub;
        activeUnsub = null;
        if (fn) { try { fn(); } catch { /* transport unsubscribe best-effort */ } }
      };

      const enterFrontDesk = () => {
        gen += 1;
        clearWatchTimer();
        unsubscribeActive();
        connection = "front_desk";
        frontDeskNotice = true;
        notify();
      };

      const checkKilled = (): boolean => {
        if (closed) return true;
        if (safeKill(config.killSwitch)) { enterFrontDesk(); return true; }
        return false;
      };

      const schedule = (delayMs: number, task: () => void) => {
        clearWatchTimer();
        hasTimer = true;
        timerHandle = config.timer.setTimer(() => {
          hasTimer = false;
          timerHandle = null;
          task();
        }, Math.max(0, delayMs));
      };

      const handleFailure = (myGen: number) => {
        if (closed || myGen !== gen) return;
        if (checkKilled()) return;
        unsubscribeActive();
        if (channelCursor >= channels.length) { enterOffline(); return; }
        const delay = computeBackoffDelay(stepAttempt, policy);
        stepAttempt += 1;
        schedule(delay, () => {
          if (closed || checkKilled()) return;
          tryChannelAt(channelCursor);
        });
      };

      const enterOffline = () => {
        recovering = true;
        connection = "offline";
        frontDeskNotice = false;
        notify();
        if (reconnectRound >= maxRounds) return;
        const delay = computeBackoffDelay(reconnectRound + 1, policy);
        schedule(delay, () => {
          if (closed || checkKilled()) return;
          reconnectRound += 1;
          runPass(true);
        });
      };

      const tryChannelAt = (index: number) => {
        if (closed || checkKilled()) return;
        if (index >= channels.length) { enterOffline(); return; }
        channelCursor = index + 1;
        const t = channels[index]!;
        const myGen = ++gen;
        try {
          const unsub = t.subscribe(
            ticketId,
            (board) => handleUpdate(board, myGen),
            () => handleFailure(myGen),
          );
          if (closed || myGen !== gen) {
            if (typeof unsub === "function") { try { unsub(); } catch { /* ignore */ } }
            return;
          }
          activeUnsub = typeof unsub === "function" ? unsub : () => {};
          channel = t.kind;
          if (!recovering) connection = "live";
          frontDeskNotice = false;
        } catch {
          handleFailure(myGen);
        }
      };

      const runPass = (_isReconnect: boolean) => {
        channelCursor = 0;
        stepAttempt = 1;
        if (!recovering) connection = "connecting";
        tryChannelAt(0);
      };

      function handleUpdate(board: QueueBoard, myGen: number): void {
        if (closed || myGen !== gen) return;
        if (checkKilled()) return;
        if (!isValidQueueBoard(board)) return;
        const asOfMs = Date.parse(board.asOf);
        const boardJson = JSON.stringify(board);
        if (lastAsOfMs !== null && asOfMs < lastAsOfMs) return;
        if (lastAsOfMs !== null && asOfMs === lastAsOfMs && boardJson === lastBoardJson) return;

        const derived = deriveView(board, ticketId, board.asOf, { staleAfterSeconds });
        lastAsOfMs = asOfMs;
        lastBoardJson = boardJson;
        if ("status" in derived) {
          lastView = null;
        } else {
          let nowMs = asOfMs;
          try { nowMs = config.timer.now(); } catch { nowMs = asOfMs; }
          const delta = nowMs - asOfMs;
          const fresh = delta >= 0 && delta <= staleAfterSeconds * 1000 ? "live" : "stale";
          lastView = withFreshness(derived, fresh);
        }
        recovering = false;
        connection = "live";
        frontDeskNotice = false;
        if (lastView) writeCache(ticketId, lastView);
        notify();
      }

      tryChannelAt(0);

      const snapshot = (): QueueSnapshot => ({
        ticketId,
        view: lastView === null ? null : (connection === "offline" ? withFreshness(lastView, "offline") : lastView),
        connection,
        channel,
        asOf: lastView ? lastView.asOf : null,
        frontDeskNotice,
      });

      return {
        ticketId,
        getSnapshot: snapshot,
        onChange(fn: () => void) {
          listeners.add(fn);
          return () => { listeners.delete(fn); };
        },
        stop() {
          if (closed) return;
          closed = true;
          gen += 1;
          clearWatchTimer();
          unsubscribeActive();
          listeners.clear();
        },
        checkKillSwitch() {
          checkKilled();
        },
        retryNow() {
          if (closed || checkKilled()) return;
          clearWatchTimer();
          unsubscribeActive();
          reconnectRound = 0;
          runPass(false);
        },
      };
    },
  };
}

function safeKill(killSwitch: () => boolean): boolean {
  try { return killSwitch() === true; } catch { return true; }
}
