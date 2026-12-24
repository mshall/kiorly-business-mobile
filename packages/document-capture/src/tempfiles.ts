import type { TempFileRef } from "./types";

/** Temp files live in app-private storage and are deleted on: retake, cancel, successful upload, screen close, and after this age (app backgrounded or crashed). */
export const TEMP_FILE_MAX_AGE_MS = 15 * 60 * 1000;

const NEXT: Readonly<Record<TempFileRef["state"], readonly TempFileRef["state"][]>> = {
  CREATED: ["IN_USE", "DISCARDED"],
  IN_USE: ["UPLOADED", "DISCARDED"],
  UPLOADED: ["DELETED"],
  DISCARDED: ["DELETED"],
  DELETED: [],
};
export const canMoveTemp = (from: TempFileRef["state"], to: TempFileRef["state"]) => NEXT[from].includes(to);

/** Pure planner: which refs a cleanup pass must delete now. Never plans UPLOADED-in-flight files younger than the age limit. */
export function planTempCleanup(refs: readonly TempFileRef[], nowMs: number, maxAgeMs = TEMP_FILE_MAX_AGE_MS): TempFileRef[] {
  return refs.filter((r) => {
    if (r.state === "DELETED") return false;
    if (r.state === "DISCARDED" || r.state === "UPLOADED") return true;
    return nowMs - r.createdAtMs >= maxAgeMs;
  });
}
