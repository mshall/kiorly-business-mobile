# @kiorly/secure-sharing 0.1.1

Secure sharing client core (KUXF capability CAP-09). Pure TypeScript, zero runtime dependencies, no React Native or DOM import. Status: BUILT and FIXTURE_TESTED (fake transport, deep-links resolver from this repository). Not yet adopted by any app; nothing deployed. Server half: `@kiorly/platform/share-token` (kiorly-backend-components 0.11.0).

## Model
| Piece | Rule |
|---|---|
| Link | Only the opaque handle `shr_...`, built through the `@kiorly/deep-links` builder port: `https://<host>/s/<handle>` or `kiorly://s/<handle>`. No query, no fragment, no name, no phone number, no token. The link alone grants nothing. |
| Access code | 128-bit code, shown ONCE to the sender (`created.code.reveal()` returns it, the second call throws), handed to the recipient by a different channel. Never in a link, share sheet, preview, notification or log: the secret object prints as `[secret]` in every string, JSON and inspect path. |
| Expiry and counts | General: default 24 h, max 72 h; clinical: default 4 h, max 24 h; bounded access counts. The package refuses out-of-bounds requests early; the server is authoritative. |
| Preview | Closed shape `{state, category, clinical, requiresVerification, expiresAt}`; unknown, expired and revoked look the same (`unavailable`). Any extra field is refused. |
| Clinical content | The link and the code are never enough: the recipient must also pass verification (`needs_verification` step). A clinical preview that says otherwise is refused as a server fault. |
| Revoke | `sender.revoke(handle)`; one-way, effective at the next server check; works with the kill switch off. No restore function exists. |
| Kill switch | `kuxf.secure_sharing` (`isEnabled`). Off: create and every recipient step are refused, the grant is dropped; revoke still works. |

## Use
```ts
import { createLinkResolver } from "@kiorly/deep-links";
import { SHARE_ROUTE, createShareSender, createRecipientFlow, SECURE_SHARING_FLAG } from "@kiorly/secure-sharing";

const links = createLinkResolver({ ...APP_TABLE, routes: [...APP_TABLE.routes, SHARE_ROUTE] });   // route /s/<handle> -> /shared/<handle>
const sender = createShareSender({ transport, buildLink: links.build, linkOptions: { via: "web", hosts }, isEnabled: () => flags.isOn(SECURE_SHARING_FLAG) });
const share = await sender.create({ scope: "clinical", category: "report", productKey: "clinic", resourceRef, recipientRef });
Share.share(share.sharePayload(locale));          // generic sentence + link, never the code
showOnce(share.code.reveal());                    // ABCD-EFGH-... ; the next reveal() throws

const flow = createRecipientFlow({ transport, isEnabled });
await flow.open(handleFromResolvedLink);          // PHI-free preview
await flow.submitCode(typed);                     // then flow.submitProof(otp) for clinical shares
const grant = flow.grant()?.reveal();             // Authorization header of the owning product's requests, never a URL
```
`transport` is a port (`mint`, `revoke`, `preview`, `redeem`, `verify`) returning the server wire shapes; every answer is validated strictly. Call `flow.leave()` when the screen closes, the app backgrounds or the user signs out.

## Not in this package
No share-sheet or clipboard call (the app passes `sharePayload` to its own sheet; device behaviour UNVERIFIED), no QR rendering, no delivery of the code, no persistence of any share state, no app screen. Wording review of the four locales is a human step (UNVERIFIED).
