# @kiorly/notification-actions

Pure TypeScript notification category, quiet payload, tap routing and class B acknowledgement core for KUXF CAP-18 (KUXF-18), now at 0.2.0 adding the CAP-20 pure widgets policy slice. Zero runtime dependencies, no Expo/React Native/DOM imports, no push sender and no app resolver edits.

## Scope (first library item only)
- Merging the two app `push.ts` copies and editing app resolvers (`W381` adoption lane) are **NOT** in this item.
- No push network calls, no device-token handling, no HMS/FCM/APNs claims — `FIXTURE_TESTED` only (no device evidence).

## Kill switch
Flag `kuxf.notification_actions` (contracts additive minor, schema-valid snake_case per KX-08 regex, class `Module`, default ON). `isNotificationActionsEnabled(v)` true unless strictly `false`. Off blocks payload build (`disabled`), tap routing (`refused`, `disabled`) and ack dispatch (`disabled`) without calling `buildLink`, `resolveLink`, `ledger` or `send`; nothing already delivered is deleted and nothing is auto-acknowledged.

## Category model and opaque action ids
Closed built-in categories (`DEFAULT_NOTIFICATION_CATEGORIES`): `general`, `reminder`, `security`. Each has fixed `titleKey`/`bodyKey` into this package's static strings table, a fixed `channel` id, an explicit `allowedActionIds` list and `ackAllowed` boolean (`security` allows `open` only and `ackAllowed: false`). Unknown categories are refused (`unknown_category`) via `Map` lookup — prototype names like `__proto__` are never matched. Action ids must match `isOpaqueActionId` (`/^[a-z][a-z0-9_]{0,23}$/`) **and** be in the category's `allowedActionIds` (so neither `unknown_btn` nor format-sounding `patient_123` is accepted unless explicitly registered — built-ins only allow `open` and `acknowledge`).

## Quiet lock-screen payload (`buildQuietPayload(input, links?, cfg?)`)
- **Closed input keys**: only `categoryId`, `reference`, `target`, `actionIds`, `locale`, `ackKey` are allowed at the top level, and only `kind`, `id`, `key` inside `target`. Any extra key (for example `title`, `body`, `patientName`, `mrn`) causes a refusal `unexpected_payload_field` with **no partial payload and no echo of the offending key or value**.
- `title` and `body` on the returned payload come **only** from `NOTIFICATION_TEXTS` static category strings for the chosen locale — there are no placeholders `{...}` and no caller free text can reach them. The returned payload has no patient name, birth date or identifier fields; `reference` must be a server-issued opaque handle matching `/^[A-Za-z0-9][A-Za-z0-9_-]*$/` with length 12..64 (`reference` is never rendered as title/body and never interpolated into any route string by this package). Returned payload and action items are frozen.
- **Links built ONLY through deep-links `build()`**: `input.target` (`{ kind, id?, key? }`) is passed to the injected `buildLink(kind, arg, options)` port whose signature matches `LinkResolver["build"]` from `@kiorly/deep-links`. The returned string is used **verbatim** (`payload.link === buildResult`) — the package never constructs, concatenates, appends or reformats URL strings, and never falls back to string building. When `target` is present and no `buildLink` port is supplied -> refusal `link_builder_missing`; when `buildLink` returns `null` (unknown route kind, non-opaque id, disallowed host/via per deep-links) -> refusal `invalid_link` with no partial payload. Verified in tests with the real `createLinkResolver` from `packages/deep-links/src` AND in pack smoke with the installed `@kiorly/deep-links` tarball.
- `actions` on the payload is a list of `{ id: actionId }` opaque ids only (UI looks up static localized labels via `notificationActionLabel(locale, actionId)` which returns `undefined` for unknown action ids, never echoing input). `acknowledge` in `actionIds` requires a valid `ackKey` and a category with `ackAllowed: true`.

## Tap routing (`routeNotificationTap({ data, actionId? }, deps, cfg?)`)
- `data` is the raw OS notification data object; the package reads **only** `category`, `link`, `reference` and `ackKey` after strict validation and **never copies** `title`, `body`, `patientName` or any other key from tap data into its result.
- `actionId` omitted -> default `"open"`. Any action id not in the category's `allowedActionIds` (or failing opaque format) is refused `unknown_action` without calling `resolveLink`.
- `open`: requires string `link` from the payload and passes it to injected `deps.resolveLink` (`resolve` from deep-links) — the returned in-app route target is returned directly from the resolver result, never assembled by string concatenation here (`missing_link` / `route_resolution_failed` refusals on bad input or resolver throw).
- `acknowledge`: allowed only when category `ackAllowed` and valid `data.ackKey`/`data.reference` -> returns `{ status: "ack", operation }` where `operation` is a frozen class B operation `{ kind: "notification.acknowledge", opClass: "B", actionId: "acknowledge", reference, idempotencyKey: "ack:" + ackKey, category }`. Routing never calls network/send itself.

## Class B replay-safe acknowledgements (`dispatchClassBAck`)
- Only `opClass: "B"` and `kind: "notification.acknowledge"` (plus category `ackAllowed`) are accepted; class E/D/C ops refused `class_not_b` with **zero** ledger or send calls.
- Dedupe port `AckLedgerPort.claim(idempotencyKey): Promise<boolean>` must perform an **atomic check-and-mark** (true on first sight, false on replay). `claim` errors fail closed (`failed`, `ledger_failed`) and **do not call `send`**. `claim` false -> `duplicate` and `send` is **not called**. First claim -> calls `send(operation)` once (boolean `true` -> `sent`, `false` or throw -> `failed`, `send_failed` without error text leak).
- Scope of guarantee: the ledger port provides local atomic tap-replay deduplication (tested with 5 sequential and 20 concurrent replays -> exactly 1 `send`); durable cross-device replay still goes through `@kiorly/offline` queue class B semantics with the same `idempotencyKey` carried to the server for server-side idempotency. Dedupers in this package are stateless per operation (state lives in the injected ledger port, so sharing one ledger instance shares dedupe across calls).

## Strings and entries
`notificationMessage(locale, key)` (22 keys across `ar`, `en`, `fr`, `es`; `fr`/`es` `MACHINE_DRAFT`, Latin digits only; quiet strings have no placeholder braces; explicit English fallback for unknown locale). Entries: `.` and `./testing` (link build/resolve spies, atomic ack ledger fake, send spy). Build: `node packages/notification-actions/scripts/build.mjs`; pack + real deep-links tarball smoke + vendor sha256: `node packages/notification-actions/scripts/pack-vendor.mjs`.

## CAP-20 pure widgets policy (0.2.0)

`buildWidgetSnapshot(input, links?, cfg?)` implements the wave 4 pure widgets policy (`OWNERSHIP_AND_FILE_MAP` row `CAP-18, 20, 24`, `WAVE_PLAN`, `PLATFORM_FACTS` section 4). Because iOS Lock Screen widgets are visible without unlocking and Android lock-screen widget facts remain UNVERIFIED, the policy permits **no** patient or clinical data on any widget or shortcut surface:

- Closed `surface` values: `lock_screen`, `home_screen`, `app_shortcut`, `app_intent`. Closed `kind` values: `open_app`, `general_update`, `general_reminder`.
- `title`, `body` and `shortcutLabel` come strictly from static `WIDGET_MESSAGES` strings in `ar`/`en`/`fr`/`es` (`WIDGET_STRING_REVIEW_STATUS = "MACHINE_DRAFT"`; native/human review is a release step). Caller-supplied `title`, `body` or any unknown input key returns `refused/unexpected_field` without echoing the key or values.
- `reference` must pass CAP-18 `isOpaqueReference` (12-64 chars `[A-Za-z0-9_-]`) and is carried only as `reference`, never rendered into text. Snapshots carry literal `containsSensitiveData: false`.
- Optional `target` link is built only by delegating to `buildQuietPayload` with injected `links.buildLink`; target `id`/`key` must also pass `isOpaqueToken` and extra target keys are refused. Target kind validation stays in `buildQuietPayload`.
- Kill switch: `cfg.isEnabled()` (fail-closed on false or throw) plus exported `WIDGETS_FLAG_KEY = "kuxf.widgets"` and `isWidgetsEnabled(flag)` (default ON unless strict `false`). `kuxf.widgets` is not yet registered in contracts (`flags/catalogue.json` held by another claim).
- Scope: policy only. Native WidgetKit / App Intents / Glance adapters and store declarations are separate future work requiring device evidence.
