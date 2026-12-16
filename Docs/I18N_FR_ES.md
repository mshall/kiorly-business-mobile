# French and Spanish in Kiorly for Business (programme KIORLY_I18N_FR_ES, package W2-BM-1)

Contract: `@kiorly/contracts` 1.91.0 (`/i18n`), vendored in `vendor/`. Evidence labels: BUILT, FIXTURE_TESTED. Device run: HOSTED UNVERIFIED. Store release: none.

## What is here
- `src/i18n/index.ts`: one loop builds a bundle per language (`ar`, `en`, `fr`, `es`); the English/Arabic merge order, the deep-merge conflict rule (later file wins) and the number formatter hook are unchanged in meaning.
- `src/i18n/lang/{fr,es}/*.json`: 24 files per language (core JSON plus the 23 product modules), MACHINE_DRAFT, French *vous*, Spanish *usted*, glossary rows exact. Plural groups carry `_one`, `_many`, `_other` (the plain key stays as the fallback text).
- `src/i18n/lang/critical.ts`: T3 copy (financial, consent, clinical, fiscal; `clinic-erx`, `clinic-credit`, `clinic-settlement`, `desk-pay`, `pharmacy.*`, plus the contract token classes) is written as NEEDS_NATIVE_REVIEW and **held**: it is not served; i18next falls back to English, then Arabic.
- `src/i18n/lang/languages.ts`: flags `platform.i18n_fr` / `platform.i18n_es` (OFF; internal builds use `EXPO_PUBLIC_I18N_FR` / `EXPO_PUBLIC_I18N_ES`), restore, digit system (Western for all four; Arabic-Indic only as an explicit Arabic setting), Intl tags.
- `src/i18n/lang/pref.ts`: the saved language moved from the bare `kw-lang` string to a versioned record `kw-locale-pref`. `kw-lang` is read on upgrade and mirrored (fr and es mirror as `en`) so nothing saved is lost and an older build still opens.
- `src/i18n/lang/switch.ts` and `restart.ts`: only Arabic forces RTL, so en, fr and es switch in place; Arabic to or from a Latin language restarts once (loop guard, one preference write, marker for a kill mid-switch, resume, give-up after two attempts, safe route reopened once).
- Native shell: `app.config.ts` registers `fr` and `es` with iOS and Android only in builds where their flag is ON. `src/i18n/infoplist/{fr,es}.json` hold the permission texts. `app.json` stays `ar`, `en`.
- Language menu: autonyms in the fixed order (العربية, English, Français, Español), no flags; fr and es appear only when their flag is ON.

## Not done here (explicit gaps)
- No device or simulator run, no native build, no store submission, no production OTA. Native behaviour (forceRTL plus reload, per-app language list) is FIXTURE_TESTED only.
- The flags are read from the environment in this app; wiring to the platform flag service is outside this package.
- Many screens still pick `{ar,en}` data fields with `startsWith("ar")`; in fr and es they show the English field, which is the contract's legacy mapping.
- Nothing here is native-reviewed. NATIVE_CHECK items are listed in the pull request.
