# @kiorly/nfc 0.1.0

NFC tag reading (KUXF capability CAP-19). Pure TypeScript, zero runtime dependencies, no native module, no React Native or DOM import. Status: BUILT and FIXTURE_TESTED (fake ports). **UNVERIFIED on device**: no native adapter exists and no iOS or Android hardware was used. Not adopted by any app; nothing deployed.

## Rules
| Topic | Rule |
|---|---|
| Capabilities | Read only. No tag writing, no card emulation, no UID. `NFC_CAPABILITIES` says so. |
| Tag content | A Kiorly tag carries one opaque handle (20 to 64 handle characters, never digits only): MIME record `application/vnd.kiorly.handle`, or a URI record the app's link port (deep-links resolver) turns into a handle. Text, vendor data and foreign links are ignored and never returned. Two different handles are refused. At most 4 records and 512 bytes per record. |
| Clinical identity | Purpose `clinical_identity` needs the shared identity port. Without it nothing is scanned (`unsupported`, `NO_IDENTITY_PORT`). With it the handle goes to the port and only the opaque identity reference comes back. |
| Privacy | `TagHandle` prints as `[tag]` (string, JSON, inspect); `reveal()` returns the value. Results and events carry status and reason codes only; port error text is dropped. The package never logs and never sends anything. |
| Support | `unsupported`: platform web, harmonyos or unknown; no native port; no hardware; missing iOS entitlement. `unavailable`: NFC switched off or state unknown. `disabled`: kill switch. All carry `fallback: "manual_entry"`. |
| Session | One session per native port set (iOS allows one), timeout 1 s to 60 s (default 20 s), `cancel()` asks the native port to stop. |
| Kill switch | `kuxf.nfc`, default ON, only an explicit `false` disables. |

## Platform facts
See Clinic `_docs/kuxf/PLATFORM_FACTS.md` section 3. iOS Core NFC needs the reader-session entitlement and allows one session at a time; Android needs the NFC permission and from Android 16 may notify the user at the first NFC intent. UNVERIFIED: the iOS usage-description details, Web NFC browser support (experimental, not Baseline), HMS and HarmonyOS NFC. UNSUPPORTED here: writing, card emulation, tag UID, background tag reading, Web NFC, HarmonyOS.

## Use
```ts
import { createNfcReader, messageForResult } from "@kiorly/nfc";
const reader = createNfcReader({ isEnabled: flags["kuxf.nfc"], ports, linkToHandle, identity });
const result = await reader.read({ purpose: "clinical_identity" });
if (result.fallback === "manual_entry") showManualEntry();
announce(messageForResult(result, "ar")); // through @kiorly/accessibility announce
```
Build and vendor tarball: `node packages/nfc/scripts/pack-vendor.mjs` (build, tests, pack, smoke install under native ESM and CJS, sha256).
