/** Kill switch registered in the contracts flag catalogue (default ON): only an explicit `false` disables, a missing value means ON. OFF makes the app keep its existing scan and manual entry paths. */
export const NFC_FLAG_KEY = "kuxf.nfc" as const;
export const NFC_VERSION = "0.1.0" as const;
export const isNfcEnabled = (flagValue: boolean | null | undefined): boolean => flagValue !== false;
