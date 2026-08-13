---
name: Renewal payment pattern
description: How listing renewal is gated behind a mobile-money payment without a new DB enum value
---

## The pattern

`POST /payments/renewal/initiate` creates a **`listing_fee`** payment record with `reference = "renewal:{durationDays}"`.  
The webhook at `/payments/mobile-money/webhook` detects `payment.reference?.startsWith("renewal:")`, extracts the days, and auto-calls `renewListingService(...)` on completion.

**Why not a new enum value?** Avoids a DB migration; the `payment_type` pgEnum is defined in `lib/db/src/schema/payments.ts` and changing it requires `ALTER TYPE ... ADD VALUE`, which is a separate migration step.

**How to apply:** Any future "pay-before-action" flow can use the same pattern — store the action parameters in `reference` (colon-delimited key:value), check in webhook, execute. Keep `reference` strings short (<200 chars).

## Files
- `artifacts/api-server/src/routes/payments.ts` — renewal endpoint (`POST /payments/renewal/initiate`) and webhook handler
- `artifacts/marketplace/src/pages/AccountPage.tsx` — `RenewModal` — shows mobile money fields when `feeXof > 0`, calls new endpoint

## WhatsApp retry pattern (task #30)
`lib/twilio.ts` now has `withRetry<T>(fn)` helper — 3 attempts, 500 ms / 1 s back-off — wrapping `sendSms` and `sendWhatsAppMessage`. `sendWhatsAppOtp` is NOT retried (OTP must not arrive twice).
