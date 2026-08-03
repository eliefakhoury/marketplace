---
name: CinetPay webhook security model
description: How to safely process CinetPay payment callbacks without trusting the webhook body.
---

# CinetPay webhook security model

Always call the CinetPay payment-check API (`POST /v2/payment/check`) before making **any** terminal state transition — completed, failed, or cancelled.

**Why:** The CinetPay webhook endpoint is unauthenticated (no documented signing contract). An attacker who guesses a sequential numeric payment ID can POST a forged `cpm_result=REFUSED` body and permanently cancel a legitimate pending payment before the real callback arrives. The CAS guard prevents double-activation but doesn't protect against forged failures.

**How to apply:**
- For ALL webhook callbacks (not just `completed`), call `verifyPayment(internalId)` and derive `confirmedStatus` solely from the verification response.
- If verification throws or returns null, return HTTP 500 — leave the payment pending so CinetPay retries.
- Only proceed to the CAS update + entitlement activation after verification confirms status, exact amount, and XOF currency.
- Re-check `listing.status === 'live'` before activating a boost (listing may have been taken down between initiation and callback).
- Dev mode skips verification (no real credentials); use the authenticated `GET /dev-complete/:id` endpoint which requires session + ownership.

**Price integrity:** Use an integer lookup table for all boost durations (7/15/30 days) — never `base * days / 7` which gives fractional XOF amounts that CinetPay rejects.
