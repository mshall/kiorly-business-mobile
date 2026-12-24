# Adoption steps (not applied in 0.1.0)

Status: documented, UNVERIFIED on devices. One capability per PR, pinned tarball, hotspot queue for `vendor/*.tgz` and `package-lock.json`. Adoption depends on the `@kiorly/offline` Biz adoption (shims) being merged first.

1. **Backend first**: the sync-contract entry (BACKEND_COMPONENTS_PROPOSAL.md) or an equivalent in the services the app calls. Until the server applies idempotency keys and the atomic base-revision check, the engine's retries are only as safe as the server's own de-duplication; do not enable background replay against an endpoint that does not de-duplicate.
2. **Biz shim**: add `@kiorly/sync` and `@kiorly/network-adaptation` as vendored tarballs. Build the engine next to the existing queue module:
   - `lanes: [{ id: "biz", queue }]` with the `@kiorly/offline` queue the shim exposes;
   - `owners: () => [signedInEmail]`;
   - `transport.send`: wrap the existing authenticated request function, put `buildSyncHeaders(req)` on it, return `classifyHttpResponse({ status, headers, body })`; throw `{ isNetwork: true }` only when no answer arrived; `transport.read`: the existing GET helper;
   - `network`: `createNetworkAdaptation({ port: createNetInfoPort(NetInfo) })`; `decideRetry` from the same package;
   - `isEnabled: () => isSyncEnabled(read)` once `kuxf.sync` is readable from the flag snapshot.
3. **Replace the callers of `queue.flush`** (`SyncDriver.tsx` and the sync screen's manual button) with `engine.drain({ reason: "manual" })`; keep `queue.flush` reachable behind the kill switch as the rollback path. Nothing else may call `flush` while the engine runs.
4. **UI**: render `engine.status()` and `syncMessage(stateMessageKey(state), locale)` in the sync banner; list `engine.attention()` in the conflict sheet; the buttons call `engine.resolve(laneId, opId, action, { confirmedByPerson: true })` and only offer `item.resolutions`.
5. **Foreground trigger**: pass `triggers: [{ subscribe: (l) => appStateForegroundListener(l) }]`, then `engine.start()` at sign-in and the returned stop at sign-out (sign-out also runs the offline purge).
6. **Background (DEV evidence required)**: implement `BackgroundTaskPort` over the platform module the project selects (for example an Expo background-task module over iOS BGTaskScheduler and Android WorkManager): `register` defines the task and schedules it with `requiresNetwork`, the handler passes `{ budgetMs, expired }`; return the handler's `NEW_DATA | NO_DATA | FAILED` mapped to the module's result enum. Adding the native module is an app dependency decision (dev client rebuild). Claim support per platform only with device evidence; until then `capability: "NONE"` keeps foreground sync only.
7. Pharmacy POS and stock-count call sites stay out until KUXF-05b (POLICY-01, POLICY-02).
