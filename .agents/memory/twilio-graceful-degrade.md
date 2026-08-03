---
name: API server Twilio graceful degradation
description: Twilio is optional in dev — missing TWILIO_ACCOUNT_SID/AUTH_TOKEN logs OTP instead of crashing
---

## Rule
The `artifacts/api-server/src/lib/twilio.ts` helper checks for credentials before creating a client. When `TWILIO_ACCOUNT_SID` or `TWILIO_AUTH_TOKEN` is absent, `sendWhatsAppOtp()` logs the OTP at WARN level and returns without error.

**Why:** Enables dev/test workflows without Twilio credentials provisioned. Secrets needed for production: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM (default: whatsapp:+14155238886 sandbox).

**How to apply:** Always check logs during dev to see the OTP. In production, provision all three secrets before deploying.
