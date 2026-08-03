/**
 * Mobile Money Aggregator abstraction layer.
 *
 * In dev (no AGGREGATOR_API_KEY set) every call is a no-op that logs to
 * console, matching the Twilio graceful-degrade pattern.
 *
 * To connect a real aggregator (CinetPay, Kkiapay, PayDunya, Bizao…):
 *   1. Set AGGREGATOR_API_KEY + AGGREGATOR_SITE_ID in Replit secrets
 *   2. Replace the stub body in `initiate()` with the provider's SDK call
 *   3. Implement `verifyWebhookSignature()` using the provider's secret
 */

const API_KEY  = process.env.AGGREGATOR_API_KEY;
const SITE_ID  = process.env.AGGREGATOR_SITE_ID;
const DEV_MODE = !API_KEY;

export type MobileMoneyProvider =
  | "wave" | "orange_money" | "mtn_momo"
  | "moov_money" | "free_money" | "airtel_money" | "prepaid_visa";

export interface InitiatePaymentParams {
  internalRef:  string;   // our payments.id cast to string
  provider:     MobileMoneyProvider;
  phone:        string;   // buyer's phone number
  amount:       number;   // XOF
  description:  string;
  notifyUrl:    string;   // webhook URL we pass to the aggregator
  returnUrl:    string;   // browser redirect after payment
}

export interface InitiatePaymentResult {
  externalRef:  string;   // aggregator transaction ID
  redirectUrl:  string;   // send buyer here to complete payment
}

export interface WebhookPayload {
  externalRef:  string;
  status:       "completed" | "failed" | "cancelled";
  amount:       number;
  provider:     MobileMoneyProvider;
}

/** Start a payment with the aggregator. */
export async function initiate(params: InitiatePaymentParams): Promise<InitiatePaymentResult> {
  if (DEV_MODE) {
    const fakeRef = `DEV-${params.internalRef}-${Date.now()}`;
    console.log("[MobileMoney] DEV — would initiate payment:", {
      ...params,
      apiKey: "***",
    });
    console.log(`[MobileMoney] DEV — fake externalRef: ${fakeRef}`);
    // In dev we return a redirect URL pointing back at our own return endpoint
    return { externalRef: fakeRef, redirectUrl: params.returnUrl + `?status=completed&ref=${fakeRef}` };
  }

  // ── Real aggregator call goes here ───────────────────────────────────────
  // Example CinetPay shape — replace with actual SDK / fetch call:
  //
  // const res = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
  //   method: "POST",
  //   headers: { "Content-Type": "application/json" },
  //   body: JSON.stringify({
  //     apikey:        API_KEY,
  //     site_id:       SITE_ID,
  //     transaction_id: params.internalRef,
  //     amount:        params.amount,
  //     currency:      "XOF",
  //     description:   params.description,
  //     notify_url:    params.notifyUrl,
  //     return_url:    params.returnUrl,
  //     customer_phone_number: params.phone,
  //     channels:      providerToChannel(params.provider),
  //   }),
  // });
  // const json = await res.json();
  // return { externalRef: json.data.payment_token, redirectUrl: json.data.payment_url };
  // ─────────────────────────────────────────────────────────────────────────

  throw new Error("Aggregator not configured — set AGGREGATOR_API_KEY and AGGREGATOR_SITE_ID");
}

/**
 * Verify that an incoming webhook actually came from the aggregator.
 * Returns true in dev. In production, check HMAC / token from the aggregator.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
): boolean {
  if (DEV_MODE) return true;

  // Example: CinetPay sends X-Token header equal to API_KEY
  // return signatureHeader === API_KEY;
  return signatureHeader === API_KEY;
}

/** Parse the aggregator's webhook body into a normalised WebhookPayload. */
export function parseWebhook(body: Record<string, any>): WebhookPayload | null {
  // Adapt this to whichever aggregator you connect.
  // CinetPay example shape:
  //   { cpm_trans_id, cpm_result, cpm_amount, payment_method }
  if (!body.cpm_trans_id) return null;

  const statusMap: Record<string, WebhookPayload["status"]> = {
    "00": "completed",
    "REFUSED": "failed",
    "CANCELLED": "cancelled",
  };

  return {
    externalRef: body.cpm_trans_id,
    status:      statusMap[body.cpm_result] ?? "failed",
    amount:      Number(body.cpm_amount ?? 0),
    provider:    body.payment_method ?? "wave",
  };
}
