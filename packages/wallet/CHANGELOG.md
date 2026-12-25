# Changelog

## 0.1.0 (KUXF-17, W423)
- First release (CAP-17 foundations). Pure TypeScript, zero runtime dependencies, no native code, no key, no signing.
- Closed, PHI-free pass shape (`PassDraft`: kind, opaque handle, optional start, expiry); any other field is refused; per-kind lifetime caps (appointment 90 days, queue ticket 1 day, membership 366 days).
- Provider per platform (Apple Wallet on ios, Google Wallet on android, Huawei Wallet on huawei); web and unknown are `unsupported`. Only an explicit `true` from the native availability port is `available`.
- `addPass` flow with injected ports and a server-side issuer port: kill switch, payload policy, availability, already-added check, signing, system sheet; one in-flight add per pass; codes only in results and events.
- Every non-added outcome except a user cancel offers the `in_app_code` fallback. Support is never faked.
- Messages in ar, en, fr, es (`WALLET_MESSAGES`); fr and es are machine drafts.
- Kill switch key `kuxf.wallet` (contracts flag catalogue, default ON).
