# @kiorly/offline 0.1.1

Offline-first core (KUXF capability CAP-03) for the Kiorly apps. Pure TypeScript, zero runtime dependencies, no React Native or DOM import. Encryption and storage are **ports**: the package holds no key and no algorithm. Status: BUILT and FIXTURE_TESTED only; not adopted by any app, not deployed, no device evidence.

## Safety classes (ratified 25 Dec 2026)
| Class | Meaning | What this package does |
|---|---|---|
| Class A | Read-only cache | `createReadCache`: encrypted by the vault port, expires after one day, purged at sign-out (`purgeAtSignOut`). Nothing in it can be sent to a server |
| Class B | Idempotent low-risk acknowledgement | Queued with an idempotency key; replay is safe |
| Class C | Local draft, not a record until the user submits and the server validates | `createDraftStore`: encrypted drafts per owner with a base revision; `submit` refuses unless `humanConfirmed === true`; the queue refuses a class C op without a precondition and without the human-review flag; never auto-final |
| Class D | Queued write with server re-validation and conflict parking | FIFO per owner, optional base-revision precondition, a changed server copy or a 409 parks the op for a person; the queue never retries or overwrites a parked op (no last-write-wins) |
| Class E | Online only | **Refused** with a typed `OfflineError` (`OFFLINE_CLASS_E_REFUSED`, message key `offline.refused.online_only`): payments, dispensing, prescription sign or send, clinical orders, identity changes, result approval or release. Refused by explicit class, by registered kind and by `category`; also refused again at replay if an old store contains one |

## Use
```ts
import { createOfflineQueue, createOperationRegistry, DEFAULT_OPERATIONS, offlineMessage } from "@kiorly/offline";

const queue = createOfflineQueue({
  storage,                 // KeyValueStore port (AsyncStorage, IndexedDB ...)
  vault,                   // VaultPort: seal / open / isSealed / encryptsAtRest (Keychain or Keystore backed, supplied by the app)
  registry: createOperationRegistry(DEFAULT_OPERATIONS), // unknown kinds are refused
  isEnabled: () => flags.isOn("kuxf.offline"),           // kill switch
});
try { await queue.enqueue({ product: "clinic", owner, method: "POST", path, body, label, kind: "vitals.quick", clinical: true }); }
catch (e) { toast(offlineMessage(e, locale)); } // ar, en, fr, es
await queue.flush({ owner, send, read });         // read = GET of the server copy for the precondition check
```
Every queued write gets an idempotency key (sent again unchanged on every retry). Ops of one owner replay oldest first; `after` and `resourceKey` stop a later op from overtaking an unsettled earlier one. `resolve(id, "keepMine" | "retry" | "discard")` is the only way out of a parked conflict, and it is always a person's decision.

## Rules the package enforces
- No vault means no queue: `vault` is required and has no default. A vault with `encryptsAtRest: false` is refused unless the config says `allowPlaintextStore: true` (web development only). A failed `seal` means the write is refused, never stored in the clear. A vault that cannot `open` right now keeps what is stored and refuses new writes.
- Kill switch `kuxf.offline` (contracts flag catalogue, default ON after validation): off means no new offline write, draft or cache entry (typed `OFFLINE_DISABLED`); what is already stored still replays and nothing is discarded.
- Message keys, not sentences, cross the boundary (`offline.*`, 12 keys, ar/en/fr/es). Clinical and legal wording review is a human step.
- Error `message` is the stable code; no record content ever appears in an error, a key or a log line of this package.

## Entries
`@kiorly/offline` (everything) and `@kiorly/offline/testing` (memory storage, a reversible test vault that is NOT encryption, a plaintext development vault). Build: `npm run build:offline`; vendored tarball and sha256: `npm run pack:offline` (builds, tests, packs, smoke-installs into an empty project, then copies into `vendor/`).

## Not in 0.1.0 (recorded, not changed here)
- POLICY-01: the pharmacy POS web queue (`apps/web/src/lib/offline.ts`) queues sales whose payload carries a `payments` array. Under the class table this is class E (a payment). It is NOT absorbed by this package and its behaviour is unchanged until the owners' remediation lane KUXF-05b.
- POLICY-02: the Biz pharmacy stock-count screen queues lines that the Biz document describes as "last write wins per lot". It keeps its behaviour in this package's first adoption (it queues as the Biz default class) until KUXF-05b rules on it.
- POLICY-03: the Clinic PWA runtime cache is class A with a sign-out purge; an encryption-at-rest review item is open with the Clinic owner.
- No app migrated: Biz adoption is a later, separate PR (the existing Biz offline tests already pass against this package, see `src/__tests__/offline/biz-*.test.ts`). Clinic drafts, pharmacy POS and lab phlebotomy engines keep their own code until their own adoption PRs.
- No OS background replay (that is `@kiorly/sync`, KUXF-06); no web IndexedDB adapter; no device evidence for the encrypted store.
