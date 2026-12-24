# Visual guides: Kiorly for Business mobile (shared account journeys)

Generated from `src/*.mjs` by `node tools/guides/build.mjs`; labels pinned in `_labels.lock.json` (refresh: `node tools/guides/extract-labels.mjs --esbuild <path> --bm .`). Gate: `node tools/guides/check.mjs`, also wrapped by `src/guides/guides.test.ts` (jest).
Guides: bm-sign-in, bm-account-switch, bm-devices, bm-sync, bm-inbox-ack, bm-desk-pay. fr/es are MACHINE_DRAFT; sign-in, devices, sign-out and payment are NEEDS_NATIVE_REVIEW.

Not written (see the account repo GAP_REGISTER): staff onboarding screens (behind an off-by-default flag), vertical module routes (handed to sibling programmes, counted in `matrix/code-inventory.json` as `bm-verticals`).
Evidence: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED (no ios project, no node_modules, no app build in this worktree; resized web screenshots are not used). `npm test` (jest) could not run for the same reason; the standalone gate passes.

In-app viewer: More tab, "Me" screen, "Step-by-step guides" (route `/guides`). `node tools/guides/bundle.mjs` (npm run gen:guides) converts these markdown files with the shared `guidesFromMarkdown` into `src/guides/kfb-guides.generated.json`; jest fails when that file is stale. Rebuild it after `tools/guides/build.mjs`.
