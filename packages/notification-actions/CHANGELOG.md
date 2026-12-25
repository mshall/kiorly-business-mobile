# Changelog

## 0.2.0

- Additive CAP-20 pure widgets and shortcuts policy slice: `buildWidgetSnapshot` allows only closed `WIDGET_SURFACES` (`lock_screen`, `home_screen`, `app_shortcut`, `app_intent`) and closed `WIDGET_KINDS` (`open_app`, `general_update`, `general_reminder`), emits static localized strings only (`WIDGET_MESSAGES` in ar/en/fr/es, `MACHINE_DRAFT`), `containsSensitiveData: false`, opaque `reference` and optional link built solely via `buildQuietPayload` with injected deep-links `buildLink` and opaque `id`/`key` tokens. Refuses any caller-supplied title/body/extra fields, invalid reference/kind/locale, non-opaque target ids or unsafe link without echoing input values. Kill switch via `NotificationCommonConfig.isEnabled` callback and exported `WIDGETS_FLAG_KEY = "kuxf.widgets"` (proposed, unregistered in contracts in this slice). No native WidgetKit/App Intents/Glance adapters.

## 0.1.0

- Initial pure TypeScript release (KUXF-18, CAP-18): closed category model and opaque action id validation; quiet lock-screen payload builder with closed input keys, static non-placeholder localized strings and links built verbatim via injected deep-links `build()` port (real deep-links oracle + tarball smoke tests); tap routing that ignores tap text fields and resolves links via deep-links `resolve()`; opaque class B ack operations with injected atomic claim ledger (`claim` error fails closed without send) replay-safe by `idempotencyKey`; kill switch `kuxf.notification_actions` (default ON); `ar/en/fr/es` strings; `./testing` spies/fakes and shared ESM specifier post-build.
