/** Kill switch in the contracts flag catalogue (default ON). The package never reads a flag service: the app passes the current value as `isEnabled`. */
export const SECURE_SHARING_FLAG = "kuxf.secure_sharing" as const;
export const SDK_VERSION = "0.1.0" as const;
/** Version of the wire contract shared with the server entry `@kiorly/platform/share-token` (`SHARE_CONTRACT_VERSION`). Changes only with a major version. */
export const SHARE_CONTRACT_VERSION = 1 as const;
