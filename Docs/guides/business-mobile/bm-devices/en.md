---
guideId: bm-devices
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

# See your devices, sign one out, turn on the app lock and notifications

## 1. Outcome, who and result

- **Who:** Any staff member; owners and admins also see team devices.
- **Result:** Only devices you trust stay signed in, the app asks for Face ID or fingerprint when you return, and notifications are on or off as you choose.

Use Devices and sessions to find a lost or old phone and sign it out remotely. Use the lock and notification switches on the More screen to protect this phone.

## 2. Where to start

- **Navigation:** **More** › **Devices and sessions**
- **Open directly:** `kiorly://devices`
- **On a phone:** This guide is for the phone app. Sessions of your Passport account on the web are in guide acc-sessions.

## 3. Before you begin

- You are signed in (guide bm-sign-in).
- For the app lock, the phone has Face ID or a fingerprint set up. Otherwise you see **Biometrics are not available on this device**
- To sign out another device, it is listed as Active and is not **This device**.

## 4. Steps

1. Open **More**.
2. Open **Devices and sessions**.
3. Tap **Sign out this device**. _(If another active device is listed)_
4. In the confirmation window, select **Sign out this device**. _(If another active device is listed)_
5. Tap **Biometric app lock** to turn it on. _(If biometrics are available on this phone)_
6. In **Lock after**, choose **Immediately**, 30 s or 300 s. _(If biometrics are available on this phone + the lock is on)_
7. Tap **Push notifications** to turn it on. _(If notifications are not blocked in system settings)_
8. Tap **Open system settings**. _(If you see **Blocked in system settings**)_

## 5. When your screen differs

- **Only this device listed?** Steps 3 and 4 do not apply; it shows **This device** and no sign-out button.
- **No biometrics?** Steps 5 and 6 do not apply; the switch is off and explains **Biometrics are not available on this device**
- **Notifications blocked in system settings?** Step 7 does not apply; use step 8 to open the phone settings and allow notifications there.
- **Notifications not supported?** You see **Not available on this device** Steps 7 and 8 do not apply.

## 6. What you should see

After signing a device out you see **Signed out** and its status changes. The lock row shows the switch on, and the notification row says **On: critical alerts, Rx and lab events** when enabled.

## 7. Correct, cancel or reverse

- A device you signed out must sign in again with its own method.
- Turn the lock or notifications off with the same switch.
- Devices and notifications are per product: check each connected product.

## 8. Common problems

- **What you see:** **Something went wrong**
  - **Likely reason:** The server did not accept the sign-out.
  - **Safe next step:** Try once more. If it fails again, change how you sign in (guide acc-passkey) and ask your owner to review access; do not assume the device is signed out.
- **What you see:** **No registered devices**
  - **Likely reason:** No registered devices for that product.
  - **Safe next step:** Nothing to do; push registration happens after sign-in.
- **What you see:** **Biometrics are not available on this device**
  - **Likely reason:** No Face ID or fingerprint is set up on this phone.
  - **Safe next step:** Set one up in phone settings, then return.

## 9. Related, FAQ and feedback

- Sign out or switch (guide bm-account-switch).
- Sessions on the web (guide acc-sessions).

**Does signing a device out erase its unsent work?**

Unsent records on that device are lost when it signs out; ask the person to sync first when possible.

**Last verified:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
