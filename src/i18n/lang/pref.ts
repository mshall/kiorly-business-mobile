import { isLang, legacyLang, type Lang } from "./languages";

/** The shared language preference model of Kiorly for Business (W2-BM-1).
 *
 *  Before: one bare string under `kw-lang` ("ar" or "en"). Now: a versioned record under `kw-locale-pref` holding any of the four languages, with
 *  `kw-lang` kept as a mirror (fr and es mirror as "en", the contract's legacy mapping) so an older build that is reinstalled still opens in a language it knows.
 *
 *  Rules (tested in lang-pref.test.ts):
 *   - Nothing saved is ever lost: an old install that saved "ar" or "en" is read from `kw-lang` and copied to the new record on first read; the old key is never deleted.
 *   - Corrupted, missing or unsupported values are ignored (never thrown); the caller falls back through `restoreLang` (OS language, then Arabic).
 *   - A value for a language that is switched off (fr, es flags OFF) is kept in storage, not erased: the person gets it back when the flag is on.
 *   - If an older build changed `kw-lang` after this build wrote the record (the two disagree), the newer, legacy value wins and the record is rewritten.
 *   - Writes are skipped when nothing changes (no duplicate writes). */
export const LEGACY_KEY = "kw-lang";
export const PREF_KEY = "kw-locale-pref";
export const PREF_VERSION = 1;

export interface PrefIO { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; now(): number }
interface Stored { v: 1; lang: string; at: number }

const MAX = 40;
/** Tolerant parse: the record, or a bare language string (a hand-edited or older value). Returns the raw language candidate (not yet checked against the flags). */
export function parseStored(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 400) return null;
  const t = raw.trim();
  if (t.startsWith("{")) {
    try { const o = JSON.parse(t) as Partial<Stored>; return o && o.v === PREF_VERSION && typeof o.lang === "string" && o.lang.length <= MAX ? o.lang : null; } catch { return null; }
  }
  return t.length <= MAX ? t : null;
}
const legacyValueOf = (lang: string): string => (isLang(lang) ? legacyLang(lang) : lang);

/** Reads the saved language candidate and migrates the legacy key forward. Never throws. */
export async function readPreference(io: PrefIO): Promise<string | null> {
  let rec: string | null = null, legacy: string | null = null;
  try { rec = parseStored(await io.get(PREF_KEY)); } catch { rec = null; }
  try { legacy = parseStored(await io.get(LEGACY_KEY)); } catch { legacy = null; }
  if (rec && (legacy === null || legacy === legacyValueOf(rec))) return rec; // consistent (or no legacy value at all)
  if (legacy && isLang(legacy)) {
    // first run after the upgrade, or an older build changed the language after this one: the legacy value is the truth
    await writePreference(io, legacy);
    return legacy;
  }
  return rec; // a corrupted or unknown legacy value never overrides a good record
}

/** Saves the language. Skips each write when the stored value already matches. Never throws. */
export async function writePreference(io: PrefIO, lang: Lang): Promise<void> {
  try {
    const cur = parseStored(await io.get(PREF_KEY));
    if (cur !== lang) await io.set(PREF_KEY, JSON.stringify({ v: PREF_VERSION, lang, at: io.now() } satisfies Stored));
    const mirror = legacyLang(lang);
    if (parseStored(await io.get(LEGACY_KEY)) !== mirror) await io.set(LEGACY_KEY, mirror);
  } catch { /* storage failure must never block a language switch */ }
}
