# V4-C: Business app routing and scope guard (section 07)

Status: BUILT, FIXTURE_TESTED (jest 95 suites, 880 tests; typecheck clean). Not deployed. No native build run.

## Added
- `src/lib/crossAppRoute.ts`: decides where a link or notification tap goes between Kiorly (patient) and Kiorly for Business. Exact host/scheme ownership, never substring. A patient link is never opened here: handoff when the patient app is installed, otherwise web fallback. A patient-only credential is never promoted to a provider session. Expired invitation, wrong user, region mismatch, suspended and no-access are rejected from server facts, never from URL contents. No PHI, token or URL parameter is carried into a decision.
- `src/lib/scopeGuard.ts`: user + product + organisation + branch scope. A switch aborts in-flight requests, runs registered cleaners (drafts, badges, caches outside react-query) and makes late results from the old scope unacceptable. Scoped storage keys cannot collide.
- `src/__tests__/stale-brand-scan.test.ts`: ratchet on legacy-brand strings in owned files (ceilings listed, a new occurrence fails) and a regression that no Paymob webhook or callback reference points at a legacy host. Legacy hosts in env files and `eas.json` stay until the additive cutover to verified Kiorly hosts; they are flagged, not bulk-replaced.

## Not done / missing (kept unavailable, nothing invented)
- Patient-app host list: the build variable for `patientHosts` is not defined yet (needs the patient app association from the V3 agents). Until set, patient links are classified `unknown` and rejected.
- Wiring `routeLink` into `app/+native-intent.tsx` and push handlers, and registering `ScopeGuard` cleaners in the workspace switch: next step after the patient host contract exists.
- Verified Kiorly replacements for the legacy hosts in `config/env/*.env` and `eas.json` (needs verified TEST routing).
- Association files, device and emulator checks, per-vertical role matrices on real APIs: UNVERIFIED.
