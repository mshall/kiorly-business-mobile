/** Kill switch registered in the contracts flag catalogue (default ON): only an explicit `false` disables, a missing value means ON. OFF makes the app keep showing the in-app code. */
export const WALLET_FLAG_KEY = "kuxf.wallet" as const;
export const WALLET_VERSION = "0.1.0" as const;
export const isWalletEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
