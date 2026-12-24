/** Kill switch key in the contracts flag catalogue (default ON after validation). Off: the engine replays nothing; stored operations stay exactly as they are. */
export const SYNC_FLAG_KEY = "kuxf.sync";

/** `read` is the app's own flag lookup. A missing value or a lookup that throws leaves sync ON (default ON); only an explicit `false` turns it off. */
export function isSyncEnabled(read: (key: string) => boolean | null | undefined): boolean {
  try { return read(SYNC_FLAG_KEY) !== false; } catch { return true; }
}
