# @kiorly/deep-links 0.1.1

KUXF CAP-10: deep links and handoff for Kiorly mobile apps. Pure TypeScript, zero runtime dependencies (no React, no React Native, no Expo, no URL global, no storage, no environment reads). Independent semver. Kill switch: flag `kuxf.deep_links` in the contracts flag catalogue.

Not yet adopted by any app (no migration in 0.1.0). The two apps keep their own resolvers until each migrates in its own PR.

## What it is
- `createLinkResolver(table, { isEnabled? })`: builds a resolver from a CLOSED route table. `resolve(raw, { hosts, allowInsecureLocal, liveMarkets, defaultMarket })` never throws and returns a `LinkTarget { kind, route, requiresSignIn, ... }`. Unknown scheme, host, path or malformed input returns `resolver.home`. `build(kind, { key?, id? }, { via, hosts?, host?, locale?, cc? })` creates the canonical link for a route from opaque ids only (the entry point KUXF-10 secure sharing builds on).
- `createPendingRouteStore`, `holdForSignIn`, `replayPendingRoute`: hold a route that needs a session and replay it once after sign-in (memory only, in-app paths only, optional TTL).
- `@kiorly/deep-links/presets`: the route tables of the staff app (`staffLinks`, `resolveStaffLink`, `STAFF_OPEN_ROUTE_KEYS`) and the patient app (`patientLinks`, `resolveLink`, `parseInstallReferrer`, `parseClaimCode`), identical to the app resolvers they were merged from.
- `API_VERSION` (1): changes only with a major version. `SDK_VERSION`, `DEEP_LINKS_FLAG`.

## Guarantees (tested)
- Closed table: only routes in the table resolve; heads, keys and ids are matched exactly (`constructor:x`, `__proto__` never resolve).
- No open redirect: the output route is an in-app path built from a template (one leading `/`, no scheme or host). No URL-valued parameter is read, followed or reflected; hosts are an exact allow-list that comes from the build, never from a link; https only (http for localhost only when `allowInsecureLocal`); userinfo and percent tricks in the host are rejected.
- Opaque ids only: an id is `[A-Za-z0-9_-]`, at most 256 characters, in addition to the route's own check. Names, phone numbers, e-mail addresses, dots, slashes, percent escapes and non-ASCII are rejected both when resolving and when building.
- No credentials: no token is read from a link; the sign-in redirect (scheme only) carries only the standard OIDC parameters, re-encoded. Resolving never signs in, links or merges accounts. A link that needs a session is held and replayed after the existing sign-in.
- A bad table throws when the resolver is created (duplicate or reserved kind, redirect-like or token-like head, bad scheme).

## Usage
```ts
import { createPendingRouteStore, holdForSignIn, replayPendingRoute } from "@kiorly/deep-links";
import { resolveStaffLink, configuredHosts } from "@kiorly/deep-links/presets";

const pending = createPendingRouteStore();                       // one per app, in a module
const target = resolveStaffLink(url, { hosts: configuredHosts(process.env.EXPO_PUBLIC_LINK_HOSTS) });
holdForSignIn(pending, target);                                    // only holds when target.requiresSignIn
// in the shell's effect, when the session state changes:
replayPendingRoute({ store: pending, signedIn, navigate: (r) => router.push(r as never) });
```
A new table: see `src/presets/staff.ts` (keyed `key:id` routes) and `src/presets/patient.ts` (id routes, aliases, normalisers, market prefix, `extra`).

## Differences from the app resolvers (deliberate)
- Patient: the first path segment matches case-insensitively for every route (the original did for most); `visit-status`, `claim`, locale/market fields are carried as before; the checks of length, control characters and backslash apply to bare paths too.
- `parseHosts` requires a host to start with a letter or digit (the apps accepted a leading `.` or `-`).
- Staff and patient `auth` redirect handling is one implementation configured per table.
- Not included, stays in the app: `redirectSystemPath` and expo-router glue, `app.config` association generation (`staffIntentFilters` etc.), the cross-app handoff policy (`crossAppRoute.ts`: owner of a link, web fallback, patient-app handoff). A later minor may add the handoff policy once the patient app needs it too.

## Universal link and app link association
Files are human-supplied-identifier items: `association/*.template.json` and `association/VERIFICATION_CHECKLIST.md` (not shipped in the tarball). Nothing is verified on a device. The served files come from backend-components `market/app-links`.

## Build and vendor
`npm run build:deep-links` then `npm run pack:deep-links` (build, tests, pack, smoke install, tarball and `.sha256` in `vendor/`). Consumers install `file:vendor/kiorly-deep-links-<version>.tgz`.
