---
guideId: bm-account-switch
locale: en
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: high
status: [AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Add another product, switch workspace, or sign out

## 1. Outcome, who and result

- **Who:** Any signed-in staff member.
- **Result:** The connected accounts on this phone are the ones you want.

The More screen lists every product you are connected to on this phone. Add one, open Workspaces to switch, or sign out of one product or all of them.

## 2. Where to start

- **Navigation:** **More** › **Connected accounts**
- **Open directly:** `kiorly://me`
- **On a phone:** This guide is for the phone app. For Passport workspaces on the web see guide acc-workspace.

## 3. Before you begin

- You are signed in to at least one product (guide bm-sign-in).
- Before signing out, check the unsent-changes warning: signing out deletes changes that have not reached the server (guide bm-sync).

## 4. Steps

1. Open **More**.
2. Tap **Add another product**. _(If you want to connect another product)_
3. Open **Workspaces**. _(If you want to switch workspace)_
4. Tap **Sign out**. _(If you want to sign out)_
5. In **Choose what to sign out of**, choose the product to sign out of, or **Sign out of everything** when you have several. _(If you want to sign out + more than one product is connected)_
6. In the confirmation window, select **Sign out**. _(If you want to sign out)_

## 5. When your screen differs

- **Only one product connected?** Step 5 does not apply; the confirmation opens for that product.
- **Registering another business?** The Workspaces screen shows **Registering another business is done on the web for now.** Registering a business is done on the web (guide prov-apply-setup).
- **Passport workspaces missing?** You may see **Professional, hospital and travel workspaces are not available in this version.** or **This build has no platform address, so professional, hospital and travel workspaces are not available.** in builds without them; this is not an error in your account.

## 6. What you should see

After switching, the app works as the chosen workspace (**Working as**). After signing out you return to sign-in and this device stops receiving push notifications for that product.

## 7. Correct, cancel or reverse

- Sign in again to reconnect a product (guide bm-sign-in).
- Cancel the sign-out sheet with **Cancel** before confirming.
- Records not yet sent are deleted from the phone by signing out; they cannot be restored.

## 8. Common problems

- **What you see:** **{{count}} record(s) have not reached the server yet. Signing out deletes them from this phone.**
  - **Likely reason:** Some changes are saved only on this phone.
  - **Safe next step:** Cancel, open Sync and wait for them to send or resolve them first (guide bm-sync).
- **What you see:** **Cannot reach the server. Check your connection.**
  - **Likely reason:** No connection.
  - **Safe next step:** Reconnect and try again; do not assume the sign-out reached the server.

## 9. Related, FAQ and feedback

- Sign in (guide bm-sign-in).
- Devices and sessions (guide bm-devices).

**Does switching delete my data?**

The Workspaces screen says switching clears what was loaded for the previous workspace; data on the product servers is unchanged.

**Last verified:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
