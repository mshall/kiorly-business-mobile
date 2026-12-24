# Changelog: @kiorly/accessibility

Semver. A new capability or entry point is a minor; changing a threshold, a cap, a band or a string key is a minor with a note here, because adopters may have pinned results to it (see README).

## 0.1.0 (KUXF-15 / W397, CAP-14) first release

- `contrast`: colour parsing (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` only), WCAG relative luminance and contrast ratio (translucent foreground composited, translucent background refused), `meetsContrast` for SC 1.4.3, 1.4.6 and 1.4.11 thresholds, `isLargeText`.
- `target`: SC 2.5.8 (24) and 2.5.5 (44) checks, platform minimums (iOS and web 44, Android 48), the spacing exception as `findTargetViolations`.
- `text-scale`: per-variant OS text scale caps (staff app values), `scaledFontSize`, `fontScaleBand`, `truncationPolicy` (clinical values never truncated), reflow width constant.
- `announce`: bounded status message queue and a port with a no-op fallback.
- `focus`: roving focus index and a focus scope stack for dialogs and sheets.
- `prefs`: preference model with conservative defaults, normalisation, a port, a `matchMedia` based web port with an injected function, `motionDuration`.
- `images`: clinical imagery policy (no pixel treatment of clinical images) and image alternative text rules.
- `i18n`: 14 interface strings in ar, en, fr, es (fr and es `MACHINE_DRAFT`), single-pass placeholder filling, Latin digits by default, optional Arabic-Indic digits for Arabic.
- `flag`: kill switch key `kuxf.accessibility`.
- Pure TypeScript, zero runtime and peer dependencies, no clock, randomness, network, storage or logging.
- Oracle tests: the staff app contrast helper, touch minimums and text scale caps; WCAG reference ratios.

Not included (by design): UI components, native bridges, a theme or palette, page auditing, telemetry.
