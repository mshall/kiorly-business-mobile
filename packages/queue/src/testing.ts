import type { LiveSurfaceAvailability, LiveSurfaceContent, QueueBoard, QueueCachePort, TimerPort } from "./types";

export function createFakeTimerPort(startMs = 1_000_000): TimerPort & { advance(ms: number): void; pendingCount(): number } {
  let current = startMs;
  let seq = 0;
  const tasks = new Map<number, { due: number; fn: () => void }>();
  return {
    now: () => current,
    setTimer(fn, delayMs) {
      const id = ++seq;
      tasks.set(id, { due: current + Math.max(0, Number.isFinite(delayMs) ? delayMs : 0), fn });
      return id;
    },
    clearTimer(handle) {
      if (typeof handle === "number") tasks.delete(handle);
    },
    advance(ms) {
      const target = current + Math.max(0, ms);
      let guard = 0;
      while (guard < 2000) {
        guard += 1;
        let nextId: number | null = null;
        let nextDue = Infinity;
        for (const [id, t] of tasks) {
          if (t.due <= target && (t.due < nextDue || (t.due === nextDue && (nextId === null || id < nextId)))) {
            nextDue = t.due;
            nextId = id;
          }
        }
        if (nextId === null) break;
        const task = tasks.get(nextId)!;
        tasks.delete(nextId);
        current = Math.max(current, task.due);
        task.fn();
      }
      current = target;
    },
    pendingCount: () => tasks.size,
  };
}

export function createTransportFake(kind: string, opts?: { readonly throwSubscribe?: boolean }) {
  const state = {
    transport: {
      kind,
      subscribe(ticketId: string, onUpdate: (board: QueueBoard) => void, onFailure: () => void): () => void {
        state.subs.push(ticketId);
        if (opts?.throwSubscribe) throw new Error("subscribe failed");
        let unsubscribed = false;
        state.activeSubs += 1;
        lastOnUpdate = onUpdate;
        lastFailure = onFailure;
        return () => {
          if (unsubscribed) return;
          unsubscribed = true;
          state.activeSubs -= 1;
          state.unsubscribeCount += 1;
        };
      },
    },
    subs: [] as string[],
    activeSubs: 0,
    unsubscribeCount: 0,
    emit(board: QueueBoard) {
      if (lastOnUpdate) lastOnUpdate(board);
    },
    fail() {
      if (lastFailure) lastFailure();
    },
  };
  let lastOnUpdate: ((board: QueueBoard) => void) | null = null;
  let lastFailure: (() => void) | null = null;
  return state;
}

export function createCacheFake(error?: Error): QueueCachePort & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    read(key) {
      if (error) throw error;
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key]! : null;
    },
    write(key, value) {
      if (error) throw error;
      data[key] = value;
    },
    remove(key) {
      if (error) throw error;
      delete data[key];
    },
  };
}

export function createSurfacePortFake(avail: LiveSurfaceAvailability) {
  const failures: Partial<Record<"availability" | "start" | "update" | "end", Error>> = {};
  const takeFailure = (method: keyof typeof failures) => {
    const err = failures[method];
    if (err) { delete failures[method]; throw err; }
  };
  return {
    startCalls: 0,
    updateCalls: 0,
    endCalls: 0,
    payloads: [] as LiveSurfaceContent[],
    async availability(): Promise<LiveSurfaceAvailability> {
      takeFailure("availability");
      return avail;
    },
    async start(content: LiveSurfaceContent): Promise<void> {
      this.startCalls += 1;
      takeFailure("start");
      this.payloads.push(content);
    },
    async update(content: LiveSurfaceContent): Promise<void> {
      this.updateCalls += 1;
      takeFailure("update");
      this.payloads.push(content);
    },
    async end(): Promise<void> {
      this.endCalls += 1;
      takeFailure("end");
    },
    failNext(method: "availability" | "start" | "update" | "end", err: Error) {
      failures[method] = err;
    },
  };
}
