---
guideId: bm-desk-pay
locale: en
dir: ltr
product: kiorly-for-business-mobile
area: business-mobile
device: mobile
riskTier: critical
status: [AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-business-mobile@76f47a2
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED
---

# Collect a payment at the front desk (where enabled)

## 1. Outcome, who and result

- **Who:** Front-desk staff of Radiology or Dental where online payment is switched on.
- **Result:** The payment shows Paid, either from the gateway confirmation (online) or because you recorded cash you received.

Show the patient a payment link and QR, or record cash. Online payment is marked paid only when the payment gateway confirms it; opening the link is not payment.

## 2. Where to start

- **Navigation:** **Payment**
- **Open directly:** `none (opened from a booking or invoice)`
- **On a phone:** This guide is for the phone app and needs a connection. Nothing is queued offline.

## 3. Before you begin

- Open Collect payment from a booking or an invoice. Otherwise you see **Open this screen from a booking or an invoice.**
- The product has online payment on. If you see **Online payment is not switched on for your organisation. Record cash instead.** it is off for your practice; ask your owner.
- You are online.

## 4. Steps

1. Open **Payment**.
2. In **Deposit**, choose the amount type for a deposit. _(If you collect online + you take a deposit and not the full amount)_
3. Tap **Create payment link and QR**. _(If you collect online)_
4. Tap **Check status**. _(If you collect online)_
5. In **Amount received in cash**, enter the amount of cash you actually received. _(If the patient pays cash)_
6. Tap **Record cash**. _(If the patient pays cash)_

## 5. When your screen differs

- **Online or cash?** Online: steps 2 or 3 (one of them), 4, 5. Cash: steps 6 and 7. Do not do both for the same balance.
- **Full or deposit?** Step 2 for the whole balance, step 3 for a deposit.

## 6. What you should see

Online: the payment row shows **Paid** after the gateway confirms. Cash: you see **Cash recorded**.

## 7. Correct, cancel or reverse

- There is no cancel for a payment link in the app. A refund shows on the payment as **in progress** or **done** when it is made by the product; refunds are not started from this screen.
- Wrong cash amount: tell your owner; the screen has no edit control for a recorded amount.

## 8. Common problems

- **What you see:** **Waiting for the patient**
  - **Likely reason:** The patient has not paid, or the gateway has not confirmed yet.
  - **Safe next step:** Tap **Check status** after a minute. Do not create another link or take cash until the status is clear; asking again can charge twice.
- **What you see:** **Not paid**
  - **Likely reason:** The payment did not go through.
  - **Safe next step:** Ask the patient to try again with the same link if it is still valid; check the status before anything else.
- **What you see:** **You are offline. Payment actions are never saved for later: nothing will be sent.**
  - **Likely reason:** You are offline; nothing is queued.
  - **Safe next step:** Reconnect, then check the status before repeating anything.

## 9. Related, FAQ and feedback

- Sync (guide bm-sync).

**The patient says they paid but it shows waiting.**

Only the gateway confirmation marks it paid. Check status again; if it stays waiting, tell your owner and do not collect a second time.

**Last verified:** kiorly-business-mobile@76f47a2 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN; NATIVE_CAPTURE_BLOCKED)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
