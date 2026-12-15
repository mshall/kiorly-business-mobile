# Field mode, owner and front-desk screens (world-class wave 2, 4 Dec 2026)

Gap rows: S13, S14, D06 (phone grid), D07, P09 (`_docs/verticals/gap-table.json` in the workspace). Contracts pin 1.56.0.

## Field mode (S13)

Module `clinic.field`, route `/clinic/field`, for home nurses (Nurse edition) and home physiotherapists (`pack_physio`).

**Who sees it.** The module appears when either:
- the Clinic bootstrap enables `clinic.field`; or
- until servers send that key: home visits are enabled AND the organisation's `org.edition` is `NURSE` or `org.packs` contains `pack_physio`.

A general clinic never sees it (1.56.0 orgScope).

**Screens.**
- Today's route: open visits first, in time order; progress; what is waiting to sync.
- A visit, in steps: travel → arrive → vitals → note → sign → finish.

```mermaid
flowchart LR
  R[Today's route] --> V[Visit]
  V --> T[Depart / Arrive<br/>/home-visits/:id/*]
  V --> VS[Vitals<br/>POST /nurse/patients/:id/vitals]
  V --> N[Note + sign<br/>PUT and POST /nurse/visits/:appt/record]
  V --> P[Photos<br/>POST /nurse/visits/:appt/photos]
  V --> F[Family update<br/>POST /nurse/visits/:appt/family-update]
  V --> H[Exercise programme<br/>POST /clinical/physio/plans/:id/home-programme/share]
  V --> S[SOS hold<br/>POST /home-visits/:id/sos]
  V --> PN[Physio session note<br/>POST /clinical/physio/plans/:id/progress-notes]
  V --> M[Medicines, samples, abort<br/>existing round screen]
```

**Server side (landed 4 Dec, not deployed):** Clinic `cfd45788` / kiorly `80921c77` (bootstrap module `clinic.field`, `org.packs`, flags map; physio plans list; visit photos; Idempotency-Key, `expectedRev` and `recordedAt` on vitals, record and sign) and Dental `e51917b` (`GET /v1/patients/:ref/perio`).
- A server that sends the flags map decides `clinic.field` alone (by role and profession). The edition and pack fallback applies only to older servers.
- Parts hide on 404, and on 403 `FIELD_SCOPE_REQUIRED` or `PHYSIO_PACK_REQUIRED`.
- A queued note is guarded by the record `rev`. The server also refuses a stale `expectedRev` with 409 `RECORD_CHANGED`; a second device's sign-off gets 409 `VISIT_RECORD_LOCKED`.

**Physio session note** (pack_physio): written against the patient's active plan. It is online only, because each note uses one planned session. A session beyond the insurer's authorisation (`AUTHORISED_SESSIONS_EXCEEDED`) asks first, then resends with `acknowledgeOverCap`.

## Offline field writes (S14, flag `clinic.field_offline`, missing = off)

**Founder 8 Dec 2026 (closed as O1):** allow-list is notes + vitals + clinical sign-off (plus depart/finish). Photos, MAR and sample collection stay **online only** (photos must not sit in the phone gallery).

Always online (confirmed): money, dispensing, SOS, arrival geolocation.

| Write | Offline | Why |
|---|---|---|
| Vitals, visit note, sign-off | queued | each has an Idempotency-Key and the time it was taken; the note carries a precondition on the record's `updatedAt` |
| Depart, finish | queued | travel evidence carries its own time |
| Arrive | online only | arrival location must be live |
| SOS | online only | an alarm must reach someone now; offline, the button calls the emergency number (123 in Egypt) |
| Photos, family update, exercise programme | online only | nothing clinical is kept on the phone; messages go to people |
| Medication doses, sample collection, unsafe abort | online only | the safety checks happen at the moment of the act |

Rules that make sure a signed record is never lost:
- **Chained sign-off.** A sign-off queued after a queued note carries `after: <note op>`, so it never replays before the note. If the note conflicts, the sign-off waits.
- **Conflicts.** A changed server record makes the note a conflict. It is shown before anything is overwritten (`Docs/OFFLINE_SYNC.md`).
- **Discarding.** A queued clinical write is discarded only after a second confirmation. Discarding a note also drops the sign-off chained to it.

## Dental (D06, D07)

**D06: gum chart.**
- Full six-site grid per tooth: depth and recession steppers, bleeding, plaque, mobility, furcation (molars and upper first premolars only), implant.
- "Save, next tooth" lets a hygienist chart alone.
- Signing needs `dental.sign`.
- Change since the last signed exam: `GET /perio/:id/compare/:other`, worst sites first.
- Depth per site over the last four exams (`GET /v1/patients/:ref/perio-trend`): sites 2 mm or more worse come first.
- Voice entry waits for the shared dictation service (S22).

**D07: front desk.**
- Register a patient (`POST /v1/patients`).
- Draft an invoice from unbilled plan items (`POST /v1/invoices`) and issue it (`POST /v1/invoices/:id/issue`). Needs `dental.billing.manage`.
- Approve consent-form drafts with the legal review reference (`dental.consent.manage`).

## Pharmacy (P09)

- Stock levels for the branch (`GET /inventory/stock`, with a low-stock filter).
- Draft purchase orders with their approval tiers (`GET /purchasing/purchase-orders/:id/approvals`) and Approve (`POST .../approve`). The server enforces the tiers, the rule that the requester cannot approve, and one vote per person.
- Neither is queued offline.

## Passport sign-in to Radiology and Dental

Both products refuse a Passport access token. The app trades its own ID token, with the nonce it sent, at `POST /v1/auth/passport` (`client: "mobile"`).
- A person linked to several practices picks one: ORG_CHOICE_REQUIRED, then the signed 5-minute ticket.
- A refresh trades the refreshed ID token again; a refusal ends the session.
