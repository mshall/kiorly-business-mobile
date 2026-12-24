/** Kill switch registered in the contracts flag catalogue (additive entry, class Module, default ON after validation). */
export const KILL_SWITCH_KEY = "kuxf.signature" as const;
export interface FlagReader { isEnabled(key: string): boolean | undefined }

/**
 * Whether the drawn-signature UI may be offered. Absent value means ON (flags default ON); an explicit OFF means OFF; an evaluator that throws means OFF
 * (fail closed: the caller falls back to the plain tap acknowledgement or hides the feature, it does not guess).
 * This switch NEVER gates withdrawal: `buildRevocation` and `ConsentLedger` do not read it, and `isWithdrawalAllowed` ignores it by design.
 */
export function isSignatureEnabled(flags: FlagReader | undefined): boolean {
  if (!flags) return true;
  try { return flags.isEnabled(KILL_SWITCH_KEY) !== false; } catch { return false; }
}
export const isWithdrawalAllowed = (_flags?: FlagReader): true => true;
