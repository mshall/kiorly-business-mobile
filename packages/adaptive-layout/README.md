# @kiorly/adaptive-layout (v0.1.0)

Adaptive layout decisions for Kiorly apps (KUXF CAP-15): how many panes, which navigation pattern, how many grid columns, where a foldable hinge splits the screen, what mirrors in right-to-left and what never does. Pure TypeScript, zero runtime and peer dependencies, no UI, no native module, no clock, no randomness, no network, no storage. It decides; the app draws.

The staff and patient apps today use no window metrics at all (`useWindowDimensions` is unused), so tablet, landscape and foldable layouts are untested there. This package is the shared place for those decisions so web, the shared UI library and the mobile apps agree.

## Hard rules (tests enforce the ones that can be tested)

1. **Clinical left/right, imaging, signatures and scan codes never mirror**, in either direction (`NEVER_MIRROR`). Only chrome, directional icons and text mirror in RTL (`MIRRORED_IN_RTL`). Unknown kinds are not mirrored.
2. **The smallest layout is always safe.** Invalid or missing metrics give the compact phone layout (360 by 640, single pane, bottom bar), never an exception.
3. **Nothing sits under a hinge.** `splitAtHinge` returns the regions either side; a hinge that would leave a pane under 280 or touches an edge is ignored.
4. **Large text wins over width.** An OS text scale of 1.6 or more collapses medium windows to one pane; grids lose columns as text grows (SC 1.4.4, 1.4.10).
5. **Ports with fallbacks.** `WindowPort` and `FoldPort` are implemented by the app; the fallbacks report a compact phone and an `unknown` fold. Foldable behaviour has no device evidence (UNVERIFIED).
6. **Kill switch** `kuxf.adaptive_layout` (contracts flag catalogue, default ON). Only an explicit `false` disables; `resolveLayout` then returns the existing phone layout on any window. No content is hidden and navigation stays reachable.
7. Synthetic fixtures only. Four languages (ar, en, fr, es) for the region names; fr and es are `MACHINE_DRAFT`.

## Entry points

| Entry | Contents |
|---|---|
| `@kiorly/adaptive-layout` | everything, plus `ADAPTIVE_LAYOUT_VERSION` |
| `.../breakpoints` | `widthClass`, `heightClass`, `windowClass`, `orientationOf`, `WIDTH_BREAKPOINTS` (600, 840), `HEIGHT_BREAKPOINTS` (480, 900) |
| `.../window` | `WindowPort`, `normalizeMetrics`, `createStaticWindowPort`, `fallbackWindowPort`, `FALLBACK_METRICS` |
| `.../grid` | `gridColumns` |
| `.../rtl` | `directionFor`, `physicalSide`, `resolveEdges`, `mirrorX`, `shouldMirror`, `paneSides`, `NEVER_MIRROR`, `MIRRORED_IN_RTL` |
| `.../fold` | `FoldPort`, `normalizeFold`, `splitAtHinge`, `assignSplit`, `UNKNOWN_FOLD`, `fallbackFoldPort` |
| `.../layout` | `paneLayout`, `resolveLayout`, `navigationFor`, `MIN_PANE_WIDTH` (280), `LIST_PANE_MAX_WIDTH` (400) |
| `.../i18n` | `LAYOUT_STRINGS`, `layoutString`, `LAYOUT_STRING_REVIEW_STATUS` |
| `.../flag` | `ADAPTIVE_LAYOUT_FLAG_KEY`, `isAdaptiveLayoutEnabled` |

## Example

```ts
import { resolveLayout } from "@kiorly/adaptive-layout/layout";
const layout = resolveLayout({ window: { width, height }, fontScale, dir: "rtl", fold, enabled: flags["kuxf.adaptive_layout"] });
// layout.mode: "single" | "two-pane"; layout.navigation: "bottom-bar" | "rail" | "drawer";
// layout.listWidth for a plain two-pane screen, layout.split.{list,detail} rectangles when a foldable hinge splits the screen.
```

Rules of thumb: pass the content area, not the screen (minus a permanent rail or drawer); `listWidth` is 40 percent of a medium window and 33 percent of an expanded one, kept between 280 and 400; the list pane sits on the start side (right in Arabic).

## Not included (by design)

Any component, a native window or fold bridge, orientation locking, animation, a theme. Device behaviour (tablet, foldable, TalkBack and VoiceOver reading order of panes) is UNVERIFIED. Existing `LayoutEditor` and dashboard layout code (customisable home layout, duplicated in two apps) is a different concern and is not touched.
