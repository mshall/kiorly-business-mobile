# Offline-first and sync

* **Reads** (`useRead`): network first; on a network failure the last saved response (AsyncStorage, max 24 h) is shown with a "last saved copy (offline)" ribbon. Cleared per product on sign-out.
* **Writes** go through `mutate()`. If the device is offline and the write is `queueable`, it is persisted in the queue (`src/offline/queue.ts`) with an **idempotency key**, owner, label and optional **precondition**; the UI says "Saved offline". Otherwise the error surfaces.
* **Replay** (`SyncDriver`): when connectivity returns, on app foreground and every 60 s. FIFO per owner (never another user's queue). Outcomes: 2xx => removed; network error => stop, still pending; precondition mismatch or HTTP 409 => **conflict**; other 4xx => **failed** (user action); 5xx/429 => retry, `failed` after 6 attempts.
* **Conflicts**: a queued edit carries the base revision (`updatedAt`) of the server record. At replay the server copy is re-read; if its revision changed, the op is parked as `conflict` with the server copy and **never silently overwrites clinical data**. The Sync centre (`/sync`) shows both versions; the user chooses *Keep my change* (re-queued without the precondition) or *Discard*.
* **Status chip** (`SyncChip`): Offline (n waiting) / Syncing / n waiting / n conflicts / All synced; offline banner on every tab.

## What may be queued
| Queueable | Never queued (online only, tagged `OFFLINE:` in code) |
|---|---|
| Clinic: visit draft save (`PATCH /encounters/:id`, precondition `updatedAt`), quick vitals, home-visit depart/finish/"I'm OK"/abort | Prescription sign, lab approve, SOS/arrive (geostamp must be live), sample hand-off |
| Pharmacy: stock-count lines (class D, compare-and-set per lot on the counted value the counter saw; a changed lot parks as a conflict, never last-write-wins: KUXF-05b), alert acks, inbox read marks | Rx override/sign-off/complete, receipts, countersign, order accept/reject, anything with money |
| Lab: specimen collect (idempotent) | Validation, report signing, release |

Safety alert acknowledgement is idempotent (first acknowledger wins), safe to retry.

## Limits
On a phone the queue is stored encrypted (AES-256-GCM, key in the Keychain / Keystore, this device only; `src/offline/vault.ts`); if it cannot be encrypted the write is refused rather than saved in the clear, and web (development) keeps plain text. Sign-out (with a warning that counts unsent records) and device revocation delete the signed-out product's ops; an expired session keeps them for the same person's next sign-in. Screens show only the signed-in staff member's ops. `PATCH /encounters/:id` on a draft now also carries `baseUpdatedAt` (the revision the edit started from); the Clinic answers 409 `ENCOUNTER_CONFLICT` with the current copy if it moved, which parks the op as a conflict. *Keep my change* strips `baseUpdatedAt` so the replay is accepted.

**Stock counts (KUXF-05b, POLICY-02).** `PUT /inventory/counts/:id/lines` carries `baseQtyCounted` per line (null = the lot was uncounted). If another counter changed the lot since, the pharmacy API answers 409 `STOCK_COUNT_CONFLICT` with the current value and writes nothing; online the screen refreshes and asks for a recount, offline the op is parked in the Sync centre (resource key `pharmacy.count:<id>` keeps later saves of the same count behind it). *Keep my change* on a stock-count conflict re-bases the counts on the server's current value and queues them again (a person decided); *Discard* needs the explicit clinical-style confirmation.
