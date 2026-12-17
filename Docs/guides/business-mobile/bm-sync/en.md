---
guideId: bm-sync
locale: en
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: high
status: [AUTHORED_UNREVIEWED]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Check what is waiting to sync and resolve a conflict

## 1. Outcome, who and result

- **Who:** Any staff member.
- **Result:** Every change you made offline has reached the server, or you have chosen what to do with the ones that could not.

Changes made without a connection are saved on the phone and sent later. Use Sync and offline to see the queue and handle a record that someone else changed.

## 2. Where to start

- **Navigation:** **More** › **Sync and offline**
- **Open directly:** `kiorly://sync`
- **On a phone:** This guide is for the phone app.

## 3. Before you begin

- You are signed in (guide bm-sign-in).
- Do not sign out or switch workspace while changes are waiting (guide bm-account-switch).

## 4. Steps

1. Open **More**.
2. Open **Sync and offline**.
3. Tap **Sync now**. _(If the screen shows **Online**)_
4. Tap **Keep my change**. _(If a record shows **This record changed on the server**)_
5. Tap **Retry**. _(If a change shows **Failed**)_

## 5. When your screen differs

- **Offline?** You see **You are offline. Changes are saved on this device.** Step 3 does not apply; reconnect first.
- **Conflict?** Read **Server copy** and **My change**, then do step 4 to keep yours or step 5 to discard it. Choose one, not both.
- **Failed?** Do step 6.

## 6. What you should see

The screen shows **All synced** or **Nothing is waiting to sync** when nothing is waiting.

## 7. Correct, cancel or reverse

- Discard removes only your change; the server copy stays.
- Keep my change replaces the server copy with yours after you reviewed it. Check with the colleague first when the record is clinical.

## 8. Common problems

- **What you see:** **{{count}} failed**
  - **Likely reason:** The server rejected or could not take the change.
  - **Safe next step:** Use Retry once; if it fails again leave the change in the queue and tell your owner. Do not re-enter the same record by hand, it may duplicate.

## 9. Related, FAQ and feedback

- Sign out warning (guide bm-account-switch).

**Is offline work safe?**

It is saved on this phone until it is sent. Signing out deletes what is not sent.

**Last verified:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Content status:** AUTHORED_UNREVIEWED  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
