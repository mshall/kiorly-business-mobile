/** Package version. Moves with `package.json` (a test pins both). */
export const BIOMETRICS_VERSION = "0.1.1";
/** Kill switch registered in the contracts flag catalogue (default ON). It only turns the local lock layer off; it never relaxes a server step-up requirement. */
export const KILL_SWITCH_FLAG = "kuxf.biometrics";

/** Same keys and default the Business app already uses, so adoption does not reset user settings. */
export const LOCK_PREF_KEYS = { enabled: "kw-lock-enabled", graceSeconds: "kw-lock-grace-s" } as const;
export const DEFAULT_GRACE_SECONDS = 30;
export const MAX_GRACE_SECONDS = 900;

/** Step-up bounds. A grant never lives longer than this, whatever the caller or the server asks. */
export const MAX_STEP_UP_AGE_SECONDS = 900;
export const DEFAULT_STEP_UP_TIMEOUT_MS = 120_000;
