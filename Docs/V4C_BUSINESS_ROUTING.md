# V4-C: Business app routing and scope guard (section 07)

Status: BUILT, FIXTURE_TESTED (jest 95 suites, 880 tests; typecheck clean). Not deployed. No native build run.

## Added
- `src/lib/crossAppRoute.ts`: decides where a link or notification tap goes between Kiorly (patient) and Kiorly for Business. Exact host/scheme ownership, never substring. A patient link is never opened here: handoff when the patient app is installed, otherwise web fallback. A patient-only credential is never promoted to a provider session. Expired invitation, wrong user, region mismatch, suspended and no-access are rejected from server facts, never from URL contents. No PHI, token or URL parameter is carried into a decision.
- `src/lib/scopeGuard.ts`: user + product + organisation + branch scope. A switch aborts in-flight requests, runs registered cleaners (drafts, badges, caches outside react-query) and makes late results from the old scope unacceptable. Scoped storage keys cannot collide.
- `src/__tests__/stale-brand-scan.test.ts`: ratchet on legacy-brand strings in owned files (ceilings listed, a new occurrence fails) and a regression that no Paymob webhook or callback reference points at a legacy host. Legacy hosts in env files and `eas.json` stay until the additive cutover to verified Kiorly hosts; they are flagged, not bulk-replaced.

## Added (23 Dec 2026, FIXTURE_TESTED)
- `app/+native-intent.tsx` binds the patient app host contract: a link on the patient host with a claimed path (`kiorly-marketplace` `apps/mobile`, `ANDROID_PATH_PATTERNS`) is handed to the OS without query or fragment (patient app if installed, web otherwise). Nothing is opened or held in this app.
- Patient hosts per variant live in `config/patient-link-hosts.json` (override `PATIENT_LINK_HOST`). This app does not claim them. Own and patient hosts are also written to `extra`, so a native binary can read them.
- A patient push (`app: "patient"` or the opaque `li_` intent) is not routed here.
- Test profile (`eas.json` `preview`, `config/env/test.env`): Passport issuer and platform API moved to `passport.test.kiorly.com` and `api.test.kiorly.com`. The old names no longer resolve, so there is nothing to keep accepting.

## Not done / blocked
- `pilot` and `production` still name the legacy Passport host. Neither it nor `passport.kiorly.com` resolves; change them when the Kiorly host is live.
- The URL registry (`kiorly-workspace` `_docs/registry`) still emits the legacy platform API host for test: fix it there before running `emit-mobile-env.mjs --write-all`.
- `app.test.kiorly.com` association files carry placeholder Apple Team ID and signing SHA-256. `business.test.kiorly.com` serves no association files, so the link host stays `app.test.kiorly.com`. `test.kiorly.com` answers 403 for the patient association files.
- `ScopeGuard` cleaners are not yet registered in the workspace switch.
- Device and emulator checks, sign-in on a TEST build, per-vertical role matrices on real APIs: UNVERIFIED.
