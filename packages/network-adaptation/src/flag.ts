/** Kill switch key in the contracts flag catalogue. Default ON; only an explicit `false` turns the adaptive behaviour off. */
export const NETWORK_ADAPTATION_FLAG = "kuxf.network_adaptation";

/** `read` is the app's own flag lookup. A missing value or a lookup that throws leaves the capability ON (default ON), never blocks the app. */
export function isNetworkAdaptationEnabled(read: (key: string) => boolean | null | undefined): boolean {
  try { return read(NETWORK_ADAPTATION_FLAG) !== false; } catch { return true; }
}
