# @kiorly/sync 0.1.1

Background sync and replay engine (KUXF capability CAP-04) on top of `@kiorly/offline`. Pure TypeScript, zero runtime dependencies, no React Native or DOM import. Status: BUILT and FIXTURE_TESTED only; not adopted by any app, not deployed, **no device evidence** (the OS background task is a port with fakes: UNVERIFIED on iOS and Android).

## What it does
- Drains the offline queue through a **transport port**: FIFO per owner, an idempotency key on every request (the operation's own key, identical on every retry), bounded concurrency across lanes (one lane = one queue; the network budget lowers the bound), only the signed-in owners replay.
- Retries with `@kiorly/network-adaptation` (`decideRetry`, the budget's retry policy and concurrency; passed in, nothing imported). Offline never spends attempts, a rejected request is not retried, attempts run out into a `failed` operation for a person, three retryable failures in a row stop the drain (circuit breaker), `Retry-After` is a floor.
- A **conflict envelope** (`kiorly.sync.conflict/1`): a base-revision mismatch (found by the queue's pre-read or by the server's 409) parks the operation for a person. Never overwritten, never auto-retried. `effectiveResolutions` narrows what a person may choose (a finalised or deleted record can only be discarded).
- The **revision and idempotency contract** as types and pure helpers (`contract.ts`, `docs/SYNC_CONTRACT.md`) plus the proposal for a backend-components entry (`docs/BACKEND_COMPONENTS_PROPOSAL.md`).
- **Background task port** (`createBackgroundSync`): register/unregister behind a port, honours the OS time budget and expiry, reports `NEW_DATA | NO_DATA | FAILED`. `capability: "NONE"` is reported as unsupported.
- **Progress and status** for a UI: `status()`/`subscribe`, typed events, `attention()` for parked conflicts and failed operations, `resolve(...)` (the only way out, and it needs `confirmedByPerson: true`).
- Kill switch `kuxf.sync` (`isSyncEnabled`): off means the engine replays nothing and discards nothing; the app keeps its pre-adoption path (`queue.flush`).

## Hard rules the package enforces (each has a test)
| Rule | How |
|---|---|
| Class E never reaches the transport | the engine refuses any op whose class is not B, C or D, any online-only category (list pinned to `@kiorly/offline` by a drift test), a GET, or a missing idempotency key, before building a request |
| No last-write-wins on clinical or financial records | a changed record parks the op; `keepMine` exists only for a person, only for REVISION_MISMATCH, and for a clinical op only when the server lists it |
| A parked conflict is never auto-retried | the engine only sends `pending` ops; the single way back to `pending` is `engine.resolve(..., { confirmedByPerson: true })` |
| Sync never logs payloads | no logger in the package; events carry ids, kinds, codes and counts; a sentinel test scans events, status, summaries and stored error codes |
| No PHI in telemetry | same events; the server copy of a conflict is stored only inside the encrypted queue and is never in an event |
| Safe after a crash mid-request | the op leaves the queue only after an `applied` answer; replays reuse the stored key; fake-server crash tests at every request position (before and after the server wrote), a lost response and a failed save |

## Use
```ts
import { createSyncEngine, createBackgroundSync, classifyHttpResponse, buildSyncHeaders, isSyncEnabled } from "@kiorly/sync";
import { decideRetry } from "@kiorly/network-adaptation";

const engine = createSyncEngine({
  lanes: [{ id: "biz", queue }],                  // a @kiorly/offline queue
  owners: () => [session.email],                  // who is signed in
  transport: {                                    // the app's HTTP layer
    async send(req) {                             // req.idempotencyKey, req.baseRevision, req.method, req.path, req.body
      let res; try { res = await http(req.method, req.path, req.body, buildSyncHeaders(req)); } catch { throw Object.assign(new Error("net"), { isNetwork: true }); }
      return classifyHttpResponse(res);           // applied | conflict | rejected | retry | auth
    },
    read: (product, path) => getJson(product, path),
  },
  network,                                        // createNetworkAdaptation(...)
  decideRetry,
  isEnabled: () => isSyncEnabled(flags.read),     // kuxf.sync
});
const stop = engine.start();                      // network, queue and foreground triggers
await createBackgroundSync({ port: osPort, engine, isEnabled: () => isSyncEnabled(flags.read) }).reconcile();
```
`queue.flush` must have no other caller once the engine owns it (the queue refuses a second flush silently). Set the queue's `maxAttempts` at or above the retry policy's `maxAttempts`.

## Entries
`@kiorly/sync` (everything) and `@kiorly/sync/testing` (fake server following the contract, transport with crash faults, network, manual timer, background port). Build: `npm run build:sync`; vendored tarball and sha256: `npm run pack:sync` (builds, tests, packs, smoke-installs into an empty project, then copies into `vendor/`).

## Not in 0.1.0 (recorded, not changed here)
- No app migrated; adoption steps are in `docs/BIZ_ADOPTION.md`. No real OS adapter (iOS BGTaskScheduler, Android WorkManager): port and fakes only. Real platform behaviour needs device evidence.
- One lane drains one owner at a time, because the offline queue's `flush` is single-flight per queue and persists once at the end of a drain; a crash therefore replays the ops of that drain with the same keys (safe by the contract, proven by the crash tests). Per-op persistence and parallel owners inside one queue are REQUESTs to the `@kiorly/offline` owner.
- The backend side of the contract (atomic base-revision check, idempotency records with retention) is a proposal; no backend change was made.
- ar/en/fr/es status text is UNVERIFIED until a human reviewer signs off.
