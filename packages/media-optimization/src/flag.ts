/** Kill switch registered in the contracts flag catalogue (default ON): only an explicit `false` disables, a missing value means ON. OFF means "not processed": the app keeps its existing upload path. */
export const MEDIA_FLAG_KEY = "kuxf.media_optimization" as const;
export const MEDIA_VERSION = "0.1.0" as const;
export const isMediaOptimizationEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
