# Changelog: @kiorly/adaptive-layout

Semver. A new capability or entry point is a minor; changing a breakpoint, a pane width rule or a mirroring list is a minor with a note here, because adopters' screens depend on it.

## 0.1.0 (KUXF-15 / W397, CAP-15) first release

- `breakpoints`: window size classes (width 600 and 840, height 480 and 900), orientation.
- `window`: metrics model with a compact-phone fallback and a port.
- `grid`: `gridColumns` (minimum item width, gutter, margin, maximum, text scale aware).
- `rtl`: direction from locale, logical edges, mirroring, and the never-mirror list (imaging, laterality, signature, scan codes).
- `fold`: posture and hinge model, `splitAtHinge`, direction-aware pane assignment, `unknown` fallback port.
- `layout`: `paneLayout` and `resolveLayout` (single or two-pane, bottom bar, rail or drawer, list width, hinge split, large text collapse) behind the kill switch.
- `i18n`: four accessible region names in ar, en, fr, es (fr and es `MACHINE_DRAFT`).
- `flag`: kill switch key `kuxf.adaptive_layout`.
- Pure TypeScript, zero runtime and peer dependencies, no clock, randomness, network, storage or logging.

Not included (by design): components, native bridges, orientation lock, animation, theme, the customisable home layout code.
