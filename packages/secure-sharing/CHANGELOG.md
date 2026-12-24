# Changelog

## 0.1.0 (KUXF-10, W380)
- First release (CAP-09 client core). Pure TypeScript, zero runtime dependencies.
- Share model: opaque `shr_` handle (the only thing in a link), separate one-time access code (`SecretValue`, prints as `[secret]`, `reveal()` once), bounded expiry and access counts mirrored from the server policy (contract version 1), clinical scope requires a recipient reference.
- Link shape only through the `@kiorly/deep-links` `build()` port (`buildShareLink`, `SHARE_ROUTE`); output must be a plain `/s/<handle>` link (no query, fragment, user info or whitespace).
- Strict, closed validators for every server answer (`parsePreview`, `parseGrantResponse`, `parseMint`, `parseRevoke`): an unknown field is refused, a clinical preview without recipient verification is refused.
- `createShareSender` (create, revoke) and `createRecipientFlow` (preview, code, verification proof, grant held in memory only, attempt limits, kill switch).
- Messages in ar, en, fr, es (`SHARE_MESSAGES`); wording review by a human is pending (UNVERIFIED).
- Kill switch key `kuxf.secure_sharing` (contracts flag catalogue entry in kiorly-contracts). Server half: `@kiorly/platform/share-token` 0.11.0.
