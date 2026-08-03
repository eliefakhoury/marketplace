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

/** Send any WhatsApp message (used for expiry notifications etc.) */
export async function sendWhatsAppMessage(phone: string, body: string): Promise<void> {
  if (!accountSid || !authToken) {
    logger.info({ phone, body }, "Twilio not configured — notification logged (dev only)");
    return;
  }

  const to = phone.startsWith("whatsapp:") ? phone : `whatsapp:${phone}`;
  await getClient().messages.create({ from: fromNumber, to, body });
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

  await getClient().messages.create({ from: smsFrom, to: phone, body });
  logger.info("SMS sent");
}
