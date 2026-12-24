# @kiorly/accessibility (v0.1.0)

Accessibility helpers for Kiorly apps (KUXF CAP-14). WCAG 2.2 AA behaviours written once as small pure functions that apps, the shared UI library and tests can all call. Pure TypeScript, zero runtime and peer dependencies, no UI, no native module, no clock, no randomness, no network, no storage.

## Hard rules (tests enforce the ones that can be tested)

1. **Clinical imagery is never transformed.** `resolveImageTreatment("clinical", ...)` allows nothing (invert, grayscale, contrast, brightness and every other pixel treatment are refused); an unknown kind counts as clinical. Zoom, pan and overlays are viewing aids owned by the viewer, not treatments.
2. **Clinical values are never truncated.** `truncationPolicy("clinical-value")` is `never-truncate`; only single-line chrome may ellipsize.
3. **Fail closed on measurement.** Invalid colours, translucent backgrounds and invalid geometry give `null` or a failing result, never an invented pass.
4. **No identifiers or clinical values in announcements.** The queue takes caller text; build it from `a11yString` keys. The package has no telemetry, no logging and no storage (a source scan test enforces it).
5. **Ports for the platform.** Screen reader announcement and OS preferences come in through `AnnouncePort` and `A11yPrefsPort`; the fallbacks (`noopAnnouncePort`, `fallbackPrefsPort`) work on web, Expo and in tests. Unknown means off.
6. **Kill switch** `kuxf.accessibility` (contracts flag catalogue, default ON). Only an explicit `false` disables. OFF means the app keeps its existing behaviour (`resolvePrefs` does not read the port); it never removes a label or role the app already sets.
7. Synthetic fixtures only. Four languages (ar, en, fr, es); fr and es are `MACHINE_DRAFT`, ar and en are drafts awaiting review (`STRING_REVIEW_STATUS`).

## Entry points (import only what you need)

| Entry | Contents | WCAG 2.2 |
|---|---|---|
| `@kiorly/accessibility` | everything below, plus `ACCESSIBILITY_VERSION` | |
| `.../contrast` | `parseColor`, `contrastRatio`, `relativeLuminance`, `meetsContrast`, `isLargeText`, `CONTRAST_THRESHOLDS` | 1.4.3, 1.4.6, 1.4.11 |
| `.../target` | `checkTargetSize`, `findTargetViolations`, `platformTargetMin`, `MIN_TARGET_SIZE_AA` (24), `MIN_TARGET_SIZE_AAA` (44) | 2.5.8, 2.5.5 |
| `.../text-scale` | `clampTextScale`, `scaledFontSize`, `fontScaleBand`, `truncationPolicy`, `TEXT_SCALE_CAP`, `REFLOW_MIN_WIDTH` | 1.4.4, 1.4.10 |
| `.../announce` | `createAnnouncementQueue`, `flushAnnouncements`, `AnnouncePort`, `noopAnnouncePort` | 4.1.3 |
| `.../focus` | `nextFocusIndex`, `createFocusScopeStack` (dialogs and sheets restore focus to the opener) | 2.4.3, 2.4.7 |
| `.../prefs` | `normalizePrefs`, `resolvePrefs`, `createMediaQueryPrefsPort`, `fallbackPrefsPort`, `motionDuration` | 2.3.3, 1.4.12 |
| `.../images` | `resolveImageTreatment`, `imageA11yProps`, `KNOWN_IMAGE_TREATMENTS` | 1.1.1 |
| `.../i18n` | `A11Y_STRINGS`, `a11yString`, `joinLabelParts`, `isRtlLocale`, `STRING_REVIEW_STATUS` | 3.1.1 |
| `.../flag` | `ACCESSIBILITY_FLAG_KEY`, `isAccessibilityEnabled` | |

## Examples

```ts
import { meetsContrast } from "@kiorly/accessibility/contrast";
meetsContrast("#767676", "#ffffff");              // { ratio: 4.54, required: 4.5, pass: true }
meetsContrast("#777777", "#ffffff", { kind: "large" }); // large text needs 3:1, passes

import { findTargetViolations } from "@kiorly/accessibility/target";
findTargetViolations([{ id: "a", x: 0, y: 0, width: 16, height: 16 }, { id: "b", x: 20, y: 0, width: 16, height: 16 }]);
// both undersized and their 24 px circles overlap: [{ id: "a", ... }, { id: "b", ... }]

import { createAnnouncementQueue, flushAnnouncements } from "@kiorly/accessibility/announce";
import { a11yString } from "@kiorly/accessibility/i18n";
const q = createAnnouncementQueue();
q.enqueue(a11yString("ar", "loaded"));
flushAnnouncements(q, appScreenReaderPort);        // your port, for example AccessibilityInfo.announceForAccessibility
```

## Details worth knowing

- Contrast: the formula equals the staff app helper `src/theme/a11y.ts` on opaque colours (oracle test over 100 colour pairs). A translucent foreground is composited over the background; a translucent background gives `null`. No rounding: 4.499 fails 4.5.
- Target spacing follows SC 2.5.8: an undersized target (under 24 px on either side) passes only if a 24 px circle centred on it meets no other target and no other undersized target's circle. Touching is not meeting.
- Text scale caps are the staff app values (W236 M-01, oracle test). A smaller OS scale is honoured down to 0.5; non-finite input means 1.
- Announcements: assertive first, FIFO within a class, duplicates coalesce (and can upgrade to assertive), bounded queue drops the oldest polite message first, a throwing port never throws out of `flushAnnouncements`.
- Digits stay Latin in every language by default (identifiers, doses, money); `numerals: "arab"` converts inserted digits for Arabic only.
- RTL: `isRtlLocale` is true for `ar` only. Layout mirroring decisions (and what must never mirror: imaging, laterality, signatures, scan codes) live in `@kiorly/adaptive-layout`.

## Not included (by design)

Any UI component, a native screen reader bridge, haptics, a colour palette or theme, automated page auditing (the web gate stays `axe` in the UI library; manual review remains required by the Global Experience Standard), telemetry. Platform behaviour (TalkBack, VoiceOver, Huawei screen reader, Hermes) is UNVERIFIED: no device evidence exists.

## Build and vendor

`npm run build -w`-less: `node packages/accessibility/scripts/build.mjs`; `node packages/accessibility/scripts/pack-vendor.mjs` builds, runs the tests, packs, smoke-installs the tarball in an empty project (CommonJS and native ESM), and writes `vendor/kiorly-accessibility-0.1.0.tgz` plus its `.sha256`.
