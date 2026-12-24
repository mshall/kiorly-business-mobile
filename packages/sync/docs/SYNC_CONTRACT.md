# Revision and idempotency contract v1 (proposal text, same as `contract.ts`)

Status: PROPOSAL for `kiorly-backend-components` (see BACKEND_COMPONENTS_PROPOSAL.md). The client side is BUILT and FIXTURE_TESTED against a fake server that follows it; no real backend implements it yet.

## Request (client to server), classes B, C and D only
| Header | Rule |
|---|---|
| `Idempotency-Key` | Required on every replayed write. The operation's own key, **identical on every attempt**. At least 16 characters. |
| `X-Kiorly-Base-Revision` | Present when the user edited from a known revision (class C always; class D when the call site gave a precondition). Absent = new record. |
| `X-Kiorly-Sync-Contract` | `1`. |
Class E operations (payments, dispensing, prescription sign or send, clinical orders, identity changes, result approval or release) are never sent through this channel.

## Server behaviour (the part the backend owns)
1. **Idempotency**: store the result of the first application of a key. A second request with the same key and the same operation returns that stored result with `X-Kiorly-Idempotent-Replay: true` and does NOT write again, even if the record's revision has moved on since. A key reused with a different method, path or body is `409` with `code: "IDEMPOTENCY_KEY_REUSED"` (a client bug; the client fails it for a person and never retries). Keep records at least 90 days (`PROPOSED_IDEMPOTENCY_RETENTION_MS`); the client parks anything older than 30 days (`MAX_OP_AGE_MS`) so a key never outlives its record.
2. **Revision check, atomic with the write**: when `X-Kiorly-Base-Revision` is present and differs from the stored revision, do not write; answer `409` with the conflict envelope below. The check and the write are one transaction (the client's own pre-read is only an early warning). No endpoint treats a clinical or financial write as last-write-wins.
3. **Result**: `2xx` with `X-Kiorly-Revision: <new revision>`.

## Answers the client understands
| HTTP | Meaning for the client |
|---|---|
| 2xx | applied (replay header = stored result) |
| 409, 412 | conflict envelope in the body; the operation is parked for a person |
| 401 | wait for sign-in; nothing is lost, no attempt is spent |
| 403, 422, 428, other 4xx | rejected: the operation fails for a person (428 = a base revision was required) |
| 408, 425, 429, 5xx | retry with backoff (`Retry-After` is a floor) |

## Conflict envelope `kiorly.sync.conflict/1`
```json
{ "schema": "kiorly.sync.conflict/1", "code": "REVISION_MISMATCH",
  "resource": { "type": "encounter", "id": "..." },
  "baseRevision": "r12", "serverRevision": "r14",
  "serverState": { },
  "fields": ["note"],
  "allowedResolutions": ["keepMine", "retry", "discard"] }
```
Codes: `REVISION_MISMATCH`, `RESOURCE_GONE`, `ALREADY_FINAL`, `STATE_TRANSITION_INVALID` (server); `OP_STALE`, `UNPARSEABLE` (device). `fields` are names only. `serverState` is PHI-bearing: the device stores it inside the encrypted queue and never logs it. `allowedResolutions` is a ceiling: the device only narrows it (a finalised, gone or invalid-transition record can only be discarded; for a clinical operation `keepMine` needs the server to list it).
