import type { PrintJobMeta, PrintJobStore, StoredPrintJob } from "./types";

const clone = (j: StoredPrintJob): StoredPrintJob => JSON.parse(JSON.stringify(j)) as StoredPrintJob;

/** In-memory store (tests, web, short-lived sessions). Values are copied on the way in and out, so callers cannot mutate stored state. */
export function createMemoryStore(): PrintJobStore {
  const jobs = new Map<string, StoredPrintJob>();
  return {
    async get(id) { const j = jobs.get(id); return j ? clone(j) : undefined; },
    async put(job) { jobs.set(job.meta.id, clone(job)); },
    async delete(id) { jobs.delete(id); },
    async list() { return [...jobs.values()].map((j) => clone(j).meta as PrintJobMeta); },
  };
}
