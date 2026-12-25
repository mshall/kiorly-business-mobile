import type { ConsentEntry, ConsentStore, HealthCachePort, HealthPort, HealthSample, HealthType, RawSample, Source } from "./types";

export function createHealthPortFake(
  source: Source = "healthkit",
  opts?: {
    readonly availability?: "available" | "needs_install" | "unavailable";
    readonly granted?: string[];
    readonly samples?: Partial<Record<HealthType, RawSample[]>>;
    readonly throwOnRead?: boolean;
  },
): HealthPort & {
  setAvailability(a: "available" | "needs_install" | "unavailable"): void;
  setGranted(g: string[]): void;
  setSamples(t: HealthType, list: RawSample[]): void;
  spies: { availabilityCalls: number; requestReadCalls: HealthType[][]; readCalls: { type: HealthType; range: { from: string; to: string } }[] };
} {
  const state = {
    availabilityState: opts?.availability ?? "available",
    granted: opts?.granted as HealthType[] | undefined,
    samples: { ...(opts?.samples ?? {}) } as Partial<Record<HealthType, RawSample[]>>,
    throwOnRead: opts?.throwOnRead ?? false,
  };
  const spies = { availabilityCalls: 0, requestReadCalls: [] as HealthType[][], readCalls: [] as { type: HealthType; range: { from: string; to: string } }[] };
  return {
    source,
    spies,
    async availability() {
      spies.availabilityCalls += 1;
      return state.availabilityState;
    },
    async requestRead(types: HealthType[]) {
      spies.requestReadCalls.push([...types]);
      return { granted: state.granted ? [...state.granted] : [...types] };
    },
    async read(type: HealthType, range: { from: string; to: string }) {
      spies.readCalls.push({ type, range: { from: range.from, to: range.to } });
      if (state.throwOnRead) throw new Error("sensitive native read error detail");
      return [...(state.samples[type] ?? [])];
    },
    setAvailability(a) { state.availabilityState = a; },
    setGranted(g) { state.granted = [...g] as HealthType[]; },
    setSamples(t, list) { state.samples[t] = [...list]; },
  };
}

export function createConsentStoreFake(): ConsentStore & { entries: ConsentEntry[]; calls: { record: number; markWithdrawn: number } } {
  const state = { entries: [] as ConsentEntry[], calls: { record: 0, markWithdrawn: 0 } };
  return {
    entries: state.entries,
    calls: state.calls,
    record(entry) {
      state.calls.record += 1;
      const copy: ConsentEntry = { ...entry };
      const i = state.entries.findIndex((x) => x.type === entry.type);
      if (i >= 0) state.entries[i] = copy; else state.entries.push(copy);
    },
    markWithdrawn(type, atIso) {
      state.calls.markWithdrawn += 1;
      for (const e of state.entries) if (e.type === type) e.withdrawnAt = atIso;
    },
  };
}

export function createHealthCacheFake(): HealthCachePort & { data: HealthSample[]; clearCalls: number } {
  const data: HealthSample[] = [];
  let clearCalls = 0;
  return {
    data,
    get clearCalls() { return clearCalls; },
    read() {
      return data.slice();
    },
    write(items) {
      data.splice(0, data.length, ...(items as HealthSample[]));
    },
    clear() {
      clearCalls += 1;
      data.length = 0;
    },
  };
}

export function createClockFake(startIso = "2026-12-25T08:00:00.000Z"): { nowIso: () => string; set(iso: string): void } {
  let current = startIso;
  return { nowIso: () => current, set(iso: string) { current = iso; } };
}
