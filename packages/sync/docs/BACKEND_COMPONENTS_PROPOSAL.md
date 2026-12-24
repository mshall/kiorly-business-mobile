# Proposal: `kiorly-backend-components` sync-contract entry (not applied by this package)

Status: PROPOSAL. Sent as a mailbox REQUEST (W379 to the backend-components owner); the entry needs its owner's claim and review. Nothing in `kiorly-backend-components` was edited.

## Entry
`@kiorly/platform/sync-contract` (additive `exports` entry, listed in `groups.json`, a closure test, a section in `docs/EXTENDING.md`).

## Contents (pure, framework-free; the HTTP framework adapter stays in each service)
1. `idempotency`: `IdempotencyStorePort { begin(key, fingerprint) -> "new" | "replay"(stored result) | "reused" ; complete(key, result) }`; `fingerprint(method, path, body)`; an in-memory store for tests; a recommended SQL table shape (key, owner scope, fingerprint hash, status, result, created_at; unique on owner + key; index on created_at for retention) as a migration TEMPLATE (additive, no migration applied by the entry). Scope the key by authenticated principal and tenant, never globally.
2. `revision`: `RevisionPort { current(resource) ; compareAndSet(resource, base, write) }` and a helper that returns the conflict envelope; both the check and the write run in the caller's transaction.
3. `envelope`: the same `ConflictEnvelope` type and codes as `@kiorly/sync` `contract.ts` (copy by contract, not by import, so the backend does not depend on a mobile package; a shared types entry in `kiorly-contracts` is the better long-term home: minor release by REQUEST).
4. `headers`: constants and a parser for the three request headers and two response headers.
5. `testing`: a contract test kit (the same scenarios as the fake server in `@kiorly/sync/testing`: replay returns the stored result, reused key is rejected, mismatch parks, atomic check) that a service runs against its real endpoints.

## Rules for a service that adopts it
Class E endpoints do not accept replayed writes through this channel. Clinical and financial endpoints always require a base revision for edits of existing records (428 when missing) and never fall back to last-write-wins. Retention at least 90 days. No payload in logs, metrics or traces (log the key hash, class and outcome code only).

## Open for the owner
Where idempotency records live per service (existing tables vs a platform table), how the principal and tenant scope is derived, and whether `kiorly-contracts` should publish the envelope type.
