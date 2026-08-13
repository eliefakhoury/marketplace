import twilio from "twilio";
import { logger } from "./logger";

const accountSid  = process.env.TWILIO_ACCOUNT_SID;
const authToken   = process.env.TWILIO_AUTH_TOKEN;
const fromNumber  = process.env.TWILIO_WHATSAPP_FROM ?? "whatsapp:+14155238886";
const smsFrom     = process.env.TWILIO_SMS_FROM ?? "";

let client: twilio.Twilio | null = null;

function getClient(): twilio.Twilio {
  if (!client) {
    if (!accountSid || !authToken) {
      throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set");
    }
    client = twilio(accountSid, authToken);
  }
  return client;
}

export function generateOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function sendWhatsAppOtp(phone: string, otp: string): Promise<void> {
  // In development without Twilio credentials, just log the OTP
  if (!accountSid || !authToken) {
    logger.warn({ phone, otp }, "Twilio not configured — OTP printed to logs (dev only)");
    return;
  }

  const to = phone.startsWith("whatsapp:") ? phone : `whatsapp:${phone}`;
  await getClient().messages.create({
    from: fromNumber,
    to,
    body: `Votre code AutoMoto est : *${otp}*\nValable 10 minutes. Ne le partagez avec personne.`,
  });

  logger.info({ phone }, "WhatsApp OTP sent");
}

/**
 * Retry a Twilio API call up to 3 times with exponential back-off.
 * Delays: 500 ms → 1 000 ms before retries 2 and 3.
 * Task #30 — makes SMS/WhatsApp delivery resilient to transient Twilio errors.
 */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  const MAX = 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX; attempt++) {
    try { return await fn(); } catch (err) {
      lastErr = err;
      if (attempt < MAX) await new Promise(r => setTimeout(r, 500 * 2 ** (attempt - 1)));
    }
  }
  throw lastErr;
}

/** Send any WhatsApp message (used for expiry notifications etc.) */
export async function sendWhatsAppMessage(phone: string, body: string): Promise<void> {
  if (!accountSid || !authToken) {
    logger.info({ phone, body }, "Twilio not configured — notification logged (dev only)");
    return;
  }

  const to = phone.startsWith("whatsapp:") ? phone : `whatsapp:${phone}`;
  await withRetry(() => getClient().messages.create({ from: fromNumber, to, body }));
  logger.info({ phone }, "WhatsApp notification sent");
}

/**
 * Send a plain SMS to a phone number.
 * Uses TWILIO_SMS_FROM as the sender number.
 * Graceful-degrade: logs to console in dev when creds are missing.
 */
export async function sendSms(phone: string, body: string): Promise<void> {
  if (!accountSid || !authToken || !smsFrom) {
    // Log message content only in development to avoid exposing PII in production logs
    if (process.env.NODE_ENV !== "production") {
      logger.info({ phone, body }, "Twilio SMS not configured — message logged (dev only)");
    } else {
      logger.info("Twilio SMS not configured — message skipped");
    }
    return;
  }

  await withRetry(() => getClient().messages.create({ from: smsFrom, to: phone, body }));
  logger.info("SMS sent");
}
