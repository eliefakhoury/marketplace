/**
 * Masked VoIP call abstraction using Twilio Proxy.
 *
 * Twilio Proxy creates a session with two "masked" numbers so neither party
 * ever sees the other's real phone number. One session = one call pairing.
 *
 * Graceful-degrade pattern (matches twilio.ts / mobileMoney.ts):
 * - No TWILIO_PROXY_SERVICE_SID → dev mode, logs to console, returns fake data
 * - Credentials present → real Twilio Proxy API calls
 *
 * To activate:
 *   1. Create a Proxy Service in your Twilio Console
 *   2. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PROXY_SERVICE_SID in Replit Secrets
 *
 * Docs: https://www.twilio.com/docs/proxy/api
 */

import { logger } from "./logger";

const ACCOUNT_SID  = process.env.TWILIO_ACCOUNT_SID;
const AUTH_TOKEN   = process.env.TWILIO_AUTH_TOKEN;
const SERVICE_SID  = process.env.TWILIO_PROXY_SERVICE_SID;
const DEV_MODE     = !SERVICE_SID;

export interface CallSessionResult {
  sessionSid:    string;   // Twilio Proxy session SID
  buyerNumber:   string;   // masked number the buyer dials
  sellerNumber:  string;   // masked number the seller sees as caller ID
  expiresAt:     string;   // ISO timestamp when the session expires
}

/**
 * Create a masked call session between buyer and seller.
 * Both parties call the masked numbers — Twilio routes them to each other.
 */
export async function createCallSession(
  conversationId: number,
  buyerPhone:     string,
  sellerPhone:    string,
): Promise<CallSessionResult> {
  if (DEV_MODE) {
    const fake: CallSessionResult = {
      sessionSid:   `DEV-SESSION-${conversationId}`,
      buyerNumber:  "+22500000001",
      sellerNumber: "+22500000002",
      expiresAt:    new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    };
    logger.info({ conversationId, buyerPhone, sellerPhone, fake },
      "[VoIP] DEV — masked call session (not real)");
    return fake;
  }

  // ── Real Twilio Proxy API call ─────────────────────────────────────────
  const baseUrl = `https://proxy.twilio.com/v1/Services/${SERVICE_SID}`;
  const auth    = Buffer.from(`${ACCOUNT_SID}:${AUTH_TOKEN}`).toString("base64");

  // 1. Create a new session (TTL 30 min)
  const sessionRes = await fetch(`${baseUrl}/Sessions`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ UniqueName: `conv-${conversationId}-${Date.now()}`, Ttl: "1800" }),
  });
  if (!sessionRes.ok) throw new Error(`Twilio Proxy session create failed: ${await sessionRes.text()}`);
  const session = await sessionRes.json() as { sid: string; date_expiry: string };

  // 2. Add both participants
  for (const [identifier, friendlyName] of [[buyerPhone, "buyer"], [sellerPhone, "seller"]]) {
    const pRes = await fetch(`${baseUrl}/Sessions/${session.sid}/Participants`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ Identifier: identifier, FriendlyName: friendlyName }),
    });
    if (!pRes.ok) throw new Error(`Twilio Proxy add participant failed: ${await pRes.text()}`);
  }

  // 3. Fetch participant proxy numbers
  const partRes = await fetch(`${baseUrl}/Sessions/${session.sid}/Participants`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const parts = (await partRes.json() as { participants: Array<{ friendly_name: string; proxy_identifier: string }> }).participants;
  const buyerProxy  = parts.find((p) => p.friendly_name === "buyer")?.proxy_identifier  ?? "";
  const sellerProxy = parts.find((p) => p.friendly_name === "seller")?.proxy_identifier ?? "";

  return {
    sessionSid:   session.sid,
    buyerNumber:  buyerProxy,
    sellerNumber: sellerProxy,
    expiresAt:    session.date_expiry,
  };
}
