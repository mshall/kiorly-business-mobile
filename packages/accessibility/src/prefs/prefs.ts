export interface A11yPrefs {
  readonly reduceMotion: boolean;
  readonly reduceTransparency: boolean;
  readonly screenReader: boolean;
  readonly boldText: boolean;
  readonly highContrast: boolean;
  /** OS text size multiplier, 0.5 to 4. */
  readonly fontScale: number;
}
/** Unknown means off and 1x: the app keeps its normal presentation. */
export const DEFAULT_A11Y_PREFS: A11yPrefs = { reduceMotion: false, reduceTransparency: false, screenReader: false, boldText: false, highContrast: false, fontScale: 1 };

const FLAGS = ["reduceMotion", "reduceTransparency", "screenReader", "boldText", "highContrast"] as const;

export function normalizePrefs(input: unknown): A11yPrefs {
  if (typeof input !== "object" || input === null) return DEFAULT_A11Y_PREFS;
  const src = input as Record<string, unknown>;
  const out: { -readonly [K in keyof A11yPrefs]: A11yPrefs[K] } = { ...DEFAULT_A11Y_PREFS };
  for (const k of FLAGS) if (typeof src[k] === "boolean") out[k] = src[k] as boolean;
  const fs = src.fontScale;
  if (typeof fs === "number" && Number.isFinite(fs)) out.fontScale = Math.min(4, Math.max(0.5, fs));
  return out;
}

export interface A11yPrefsPort {
  read(): Promise<Partial<A11yPrefs>>;
  subscribe?(cb: (prefs: Partial<A11yPrefs>) => void): () => void;
}
/** Works everywhere: reports nothing known. */
export const fallbackPrefsPort: A11yPrefsPort = { read: async () => ({}) };

interface MediaQueryListLike {
  readonly matches: boolean;
  addEventListener?(type: "change", handler: () => void): void;
  removeEventListener?(type: "change", handler: () => void): void;
}
export type MatchMediaLike = (query: string) => MediaQueryListLike;

const QUERIES: ReadonlyArray<readonly [keyof A11yPrefs, string]> = [
  ["reduceMotion", "(prefers-reduced-motion: reduce)"],
  ["highContrast", "(prefers-contrast: more)"],
  ["reduceTransparency", "(prefers-reduced-transparency: reduce)"],
];

/** Web port over an injected `matchMedia` (nothing global is touched). Without it, or when it throws, nothing is known. */
export function createMediaQueryPrefsPort(matchMedia: MatchMediaLike | undefined): A11yPrefsPort {
  const snapshot = (): Partial<A11yPrefs> => {
    if (!matchMedia) return {};
    try { const o: Record<string, boolean> = {}; for (const [k, q] of QUERIES) o[k] = matchMedia(q).matches === true; return o as Partial<A11yPrefs>; } catch { return {}; }
  };
  return {
    read: async () => snapshot(),
    subscribe(cb) {
      if (!matchMedia) return () => undefined;
      const handler = () => cb(snapshot());
      const lists: MediaQueryListLike[] = [];
      try { for (const [, q] of QUERIES) { const l = matchMedia(q); l.addEventListener?.("change", handler); lists.push(l); } } catch { /* partial subscription is fine */ }
      return () => { for (const l of lists) l.removeEventListener?.("change", handler); };
    },
  };
}

export type PrefsSource = "port" | "fallback" | "disabled";
/** Never throws. `enabled: false` (kill switch off) does not read the port: the app keeps its own behaviour. */
export async function resolvePrefs(port?: A11yPrefsPort, opts: { enabled?: boolean } = {}): Promise<{ prefs: A11yPrefs; source: PrefsSource }> {
  if (opts.enabled === false) return { prefs: DEFAULT_A11Y_PREFS, source: "disabled" };
  if (!port) return { prefs: DEFAULT_A11Y_PREFS, source: "fallback" };
  try { return { prefs: normalizePrefs({ ...DEFAULT_A11Y_PREFS, ...(await port.read()) }), source: "port" }; } catch { return { prefs: DEFAULT_A11Y_PREFS, source: "fallback" }; }
}

/** Animation length after the user's motion preference: 0 under reduce motion. Negative or invalid durations are 0. */
export function motionDuration(ms: number, prefs: Pick<A11yPrefs, "reduceMotion">): number {
  if (prefs.reduceMotion || !Number.isFinite(ms) || ms < 0) return 0;
  return ms;
}
