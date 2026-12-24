import type { DrainOptions, DrainSummary } from "./types";
export type { DrainSummary };
/** What background scheduling needs from the engine. */
export interface SyncEngineLike { drain(opts?: DrainOptions): Promise<DrainSummary> }
