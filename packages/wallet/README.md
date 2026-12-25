# @kiorly/wallet 0.1.0

Wallet pass handling (KUXF capability CAP-17). Pure TypeScript, zero runtime dependencies, no native module, no React Native or DOM import. Status: BUILT and FIXTURE_TESTED (fake ports). **UNVERIFIED on device**: no native adapter exists and none was run on iOS, Android or Huawei hardware. Not adopted by any app; nothing deployed.

## Rules
| Topic | Rule |
|---|---|
| Pass content | Closed shape: `kind`, opaque `opaqueRef` (20 to 64 handle characters, never digits only), `startsAt` (appointment only), `expiresAt`. No name, phone, clinic, doctor, specialty, location or free text. The visible title is a generic string from the table, not from the draft. Unknown fields are refused, never stripped. |
| Lifetime | Appointment 90 days, queue ticket 1 day, membership 366 days from now. The server voids the pass at expiry. |
| Signing | A server-side `PassIssuer` port signs (`.pkpass`, Google Wallet save token, Huawei pass). The package holds no certificate or key. No paid signing service is proposed or approved. |
| Support | `unsupported` (platform is web or unknown, no issuer, no native port), `unavailable` (native port did not say `true`), `disabled` (kill switch). All three carry `fallback: "in_app_code"`: show the code in the app. |
| Privacy | Results and events carry status, provider and a reason code only. Error text from a port or the server is dropped. The package never logs and never sends anything. |
| Kill switch | `kuxf.wallet`, default ON, only an explicit `false` disables. |

## Platform facts
See Clinic `_docs/kuxf/PLATFORM_FACTS.md` section 5. UNVERIFIED: Apple PassKit signing and the NFC-pass entitlement, Google Wallet issuer cost and country availability, Huawei Wallet Kit availability in Egypt and MENA. UNSUPPORTED here: signing, pass update pushes, removing a pass from the wallet (not possible programmatically on iOS), NFC passes, web wallet buttons, lock-screen relevance notifications (would carry content).

## Use
```ts
import { addPass, messageForResult } from "@kiorly/wallet";
const result = await addPass({ isEnabled: flags["kuxf.wallet"], now: Date.now, ports, issuer }, { kind: "appointment", opaqueRef, startsAt, expiresAt });
if (result.fallback === "in_app_code") showCodeInApp();
toast(messageForResult(result, "ar"));
```
Build and vendor tarball: `node packages/wallet/scripts/pack-vendor.mjs` (build, tests, pack, smoke install under native ESM and CJS, sha256).
