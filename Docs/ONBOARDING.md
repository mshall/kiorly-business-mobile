# Onboarding in the staff app (OB-31)

**Where:** Me tab → "Onboarding and credentials" (`/onboarding`).

**Flag:** ON by default since 26 Dec 2026. Kill switches: the build variable `EXPO_PUBLIC_KIORLY_ONBOARDING=off` (or `false`, `0`), or a product bootstrap carrying `kiorex.staff_onboarding: false`; an explicit `false` always wins. That key is proposed: it isn't in the contracts catalogue yet. The entry shows only when `EXPO_PUBLIC_PROVIDER_API` is configured (no build profile sets it yet), and the server keeps its own applicant-portal flag, ownership checks and document scan, so ON here opens nothing by itself.

**What the professional sees:**
- **Application:** status, verified steps, and steps that need them. Every status comes from the server; a step becomes verified only when a person verifies it.
- **Credential status:** FIXTURE or SIMULATED verification never reads as verified.
- **Activation gates:** read only.
- **Passport invitations:** accept or decline.

**Document capture:**
- Camera, then quality hints:
  - under 1200 px on the long side: move closer;
  - over 10 MB: blocked;
  - cut off or sideways: refit the page.
- Upload to the application, then the task evidence. An invitation that needs a credential is accepted only after the credential is captured.
- Online only; nothing is kept on the phone.

**APIs:**
- Platform (applicant side, OB-14; not served yet, mocked in tests):
  - `GET /me/provider-applications`, answering `{ applications }`;
  - `GET /me/provider-applications/:id/activation-gates`, answering `{ gates }`;
  - `POST /me/provider-applications/:id/documents` (multipart `file` and `taskKey`, Idempotency-Key), answering `{ evidenceRef }`;
  - `POST /me/provider-applications/:id/tasks/:taskKey/evidence` with `{ evidenceRef }`: the contract operation `attachProviderTaskEvidence`.
- Passport (served):
  - `GET /api/invitations`;
  - `POST /api/invitations/:id/accept`, whose body may carry `credential_evidence_ref`;
  - `POST /api/invitations/:id/decline`.
  - `credential_required` on an invitation is OB-17 and not built yet.
- A 404 from the platform reads as "not available on this server yet".

**Token:** the Passport access token of the signed-in person. Radiology and Dental keep it next to their product session, and a product token is never sent to Kiorly.
