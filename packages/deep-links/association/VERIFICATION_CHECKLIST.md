# Universal link and app link verification checklist (human-supplied identifiers)

Status of every item below at the time of 0.1.0: `NEEDS_HUMAN` (identifiers) or `UNVERIFIED` (device behaviour). Nothing here was verified on a device or against a served file.

## A. Identifiers a human must supply (never invented by an agent or a script)
| # | Item | Where it comes from | Used in |
|---|---|---|---|
| A1 | Apple Team ID (10 characters) | Apple Developer account, Membership | `appIDs` of the apple-app-site-association file |
| A2 | iOS bundle identifier | app config (`ios.bundleIdentifier`) | `appIDs` |
| A3 | Android package name | app config (`android.package`) | assetlinks `package_name` |
| A4 | SHA-256 certificate fingerprint(s) of the signing certificate | Play Console (App signing) and the upload key if internal builds must verify; Huawei AppGallery signing key for the Huawei flavour | assetlinks `sha256_cert_fingerprints` |
| A5 | Link host per environment (test, pilot, prod) | service URL registry | Associated Domains entitlement `applinks:<host>`, intent filter host, `EXPO_PUBLIC_LINK_HOSTS` |

## B. Files (templates in this folder, served by backend-components `market/app-links`)
1. Fill the two templates only from section A; keep the placeholders out of anything committed with real values if the repo is public (identifiers are not secrets, but keep them in the app-links source of truth, not copied).
2. Served over HTTPS at `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` on every claimed host, no redirect, `application/json`.
3. Claimed paths equal the table's web paths that the app really handles (staff: `/open/` only; patient: the paths of its `ANDROID_PATH_PATTERNS`). A path claimed but not in the table opens Home; a table path not claimed opens the browser.

## C. Checks before any claim of platform support (device evidence required, UNVERIFIED until run)
| # | Check | Pass criterion |
|---|---|---|
| C1 | iOS: Apple CDN fetch of the AASA file for the host | file returned, valid JSON, expected `appIDs` |
| C2 | iOS: link tapped from Notes or Messages on a real device with the app installed | the app opens at the resolved in-app route; with the app not installed the web page opens |
| C3 | Android: `adb shell pm get-app-links <package>` | host state `verified` |
| C4 | Android: tap the link from a chat app | the app opens without a disambiguation dialog (Android 12 and later) |
| C5 | Huawei (no GMS): link opens the app or falls back to the browser | recorded per device model; do not claim support without the record |
| C6 | Cold start and warm start both resolve the same route | same `route` for `initial: true` and `initial: false` |
| C7 | Signed out: a link that needs a session opens Home, then sign-in, then the held route opens once | pending route replayed once, nothing replayed after a second sign-in |
| C8 | Hostile links (see the package test list) typed into `adb shell am start -d` and `xcrun simctl openurl` | always Home or the intended screen, never an external page |

## D. Rules the checklist never relaxes
- Links carry opaque ids only: no names, phone numbers, e-mail addresses, tokens or full URLs to another origin. Link previews and share text therefore show nothing clinical.
- The custom scheme is a fallback for installed apps; production claims use verified https hosts.
- A human records the outcome of section C in the capability tracker; an agent never marks a platform `DEVICE_VERIFIED` from this file.
