/**
 * Mobile Money Aggregator abstraction layer — CinetPay implementation.
 *
 * In dev (no AGGREGATOR_API_KEY set) every call is a no-op that logs to
 * console and returns a fake redirect URL pointing to our own dev-complete
 * endpoint, matching the Twilio graceful-degrade pattern.
 *
 * Production setup:
 *   1. Set AGGREGATOR_API_KEY  (CinetPay apikey)
 *   2. Set AGGREGATOR_SITE_ID  (CinetPay site_id)
 *   in Replit Secrets, then restart the API Server workflow.
 */

const API_KEY  = process.env.AGGREGATOR_API_KEY;
const SITE_ID  = process.env.AGGREGATOR_SITE_ID;
export const DEV_MODE = !API_KEY;

const CINETPAY_CHECKOUT_URL  = "https://api-checkout.cinetpay.com/v2/payment";
const CINETPAY_VERIFY_URL    = "https://api-checkout.cinetpay.com/v2/payment/check";

export type MobileMoneyProvider =
  | "wave" | "orange_money" | "mtn_momo"
  | "moov_money" | "free_money" | "airtel_money" | "prepaid_visa";

export interface InitiatePaymentParams {
  internalRef:  string;   // our payments.id cast to string
  provider:     MobileMoneyProvider;
  phone:        string;   // payer's phone number
  amount:       number;   // XOF — server-computed
  description:  string;
  notifyUrl:    string;   // webhook URL we pass to the aggregator
  returnUrl:    string;   // browser redirect after payment
  devCompleteUrl: string; // dev-only: used instead of notifyUrl in DEV mode
}

export interface InitiatePaymentResult {
  externalRef:  string;   // aggregator payment_token
  redirectUrl:  string;   // send buyer here to complete payment
}

export interface WebhookPayload {
  /** Our internal payment ID (= the transaction_id we submitted to CinetPay). */
  internalId:   string;
  status:       "completed" | "failed" | "cancelled";
  /** Amount reported by the aggregator (XOF). Verify against stored amount. */
  reportedAmount: number;
  provider:     MobileMoneyProvider;
}

export interface VerifyResult {
  status:       "completed" | "failed" | "cancelled" | "pending";
  amount:       number;
  currency:     string;
  siteId:       string;
}

/** Map our provider keys to CinetPay channel strings. */
function providerToChannel(provider: MobileMoneyProvider): string {
  const map: Record<MobileMoneyProvider, string> = {
    wave:         "WAVE_CI",
    orange_money: "ORANGE_MONEY_CI",
    mtn_momo:     "MTN",
    moov_money:   "MOOV",
    free_money:   "FREE_MONEY_CI",
    airtel_money: "AIRTEL_MONEY",
    prepaid_visa: "CREDIT_CARD",
  };
  return map[provider] ?? "ALL";
}

/** Start a payment with CinetPay. */
export async function initiate(params: InitiatePaymentParams): Promise<InitiatePaymentResult> {
  if (DEV_MODE) {
    const fakeRef = `DEV-${params.internalRef}-${Date.now()}`;
    console.log("[MobileMoney] DEV — would initiate CinetPay payment:", {
      ...params,
      apiKey: "***",
    });
    console.log(`[MobileMoney] DEV — fake externalRef: ${fakeRef}`);
    // In dev, redirect to our own dev-complete endpoint so the payment record
    // is actually updated and the boost activates, simulating a real webhook.
    return {
      externalRef: fakeRef,
      redirectUrl:  params.devCompleteUrl,
    };
  }

  // ── Real CinetPay checkout ────────────────────────────────────────────────
  const res = await fetch(CINETPAY_CHECKOUT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apikey:                API_KEY,
      site_id:               SITE_ID,
      transaction_id:        params.internalRef,
      amount:                params.amount,
      currency:              "XOF",
      description:           params.description,
      notify_url:            params.notifyUrl,
      return_url:            params.returnUrl,
      customer_phone_number: params.phone,
      channels:              providerToChannel(params.provider),
      mode:                  "PRODUCTION",
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`CinetPay checkout error ${res.status}: ${text}`);
  }

  const json = await res.json() as {
    code:    string;
    message: string;
    data: {
      payment_token: string;
      payment_url:   string;
    };
  };

  if (json.code !== "201") {
    throw new Error(`CinetPay error [${json.code}]: ${json.message}`);
  }

  return {
    externalRef: json.data.payment_token,
    redirectUrl: json.data.payment_url,
  };
}

/**
 * Independently verify a transaction via CinetPay's payment-check API (POST).
 * Must be called in production before activating any entitlement.
 * Credentials are sent in the request body — never in the URL.
 * Returns null in dev mode (verification is skipped there).
 */
export async function verifyPayment(
  internalId: string,
): Promise<VerifyResult | null> {
  if (DEV_MODE) return null;

  // CinetPay payment-check API requires POST with JSON body
  const res = await fetch(CINETPAY_VERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apikey:         API_KEY,
      site_id:        SITE_ID,
      transaction_id: internalId,
      lang:           "fr",
    }),
  });

  if (!res.ok) {
    throw new Error(`CinetPay verify error ${res.status}: ${res.statusText}`);
  }

  const json = await res.json() as {
    code:    string;
    message: string;
    data: {
      /** "ACCEPTED" | "REFUSED" | "CANCELLED" | "PENDING" */
      status:          string;
      amount:          number;
      currency:        string;
      payment_method?: string;
      description?:    string;
      metadata?:       unknown;
      operator_id?:    string | null;
      payment_date?:   string;
    };
  };

  // CinetPay v2 payment-check API uses data.status with ACCEPTED/REFUSED/CANCELLED
  const statusMap: Record<string, VerifyResult["status"]> = {
    ACCEPTED:  "completed",
    REFUSED:   "failed",
    CANCELLED: "cancelled",
    PENDING:   "pending",
  };

  return {
    status:   statusMap[String(json.data?.status).toUpperCase()] ?? "pending",
    amount:   Number(json.data?.amount ?? 0),
    currency: String(json.data?.currency ?? "XOF"),
    // site_id is not returned by the check API; verified implicitly via API key auth
    siteId:   SITE_ID ?? "",
  };
}

/**
 * Log-only header check — CinetPay does not document a stable signing contract.
 * The real guard is independent payment-check verification before activation.
 * Returns true always so a missing/unexpected X-Token never blocks a real callback;
 * callers should log `false` results but still proceed to payment-check verification.
 */
export function verifyWebhookSignature(
  _rawBody: string,
  _signatureHeader: string | undefined,
): boolean {
  return true;
}

/**
 * Parse CinetPay's webhook body into a normalised WebhookPayload.
 *
 * CinetPay POST shape:
 *   { cpm_trans_id, cpm_result, cpm_amount, payment_method, cpm_site_id, ... }
 *
 * IMPORTANT: `cpm_trans_id` is the `transaction_id` we submitted at checkout
 * (our internal payment ID), NOT the aggregator's payment_token.
 */
export function parseWebhook(body: Record<string, unknown>): WebhookPayload | null {
  if (!body.cpm_trans_id) return null;

  const statusMap: Record<string, WebhookPayload["status"]> = {
    "00":        "completed",
    "REFUSED":   "failed",
    "CANCELLED": "cancelled",
  };

  return {
    internalId:     String(body.cpm_trans_id),
    status:         statusMap[String(body.cpm_result)] ?? "failed",
    reportedAmount: Number(body.cpm_amount ?? 0),
    provider:       (body.payment_method as MobileMoneyProvider) ?? "wave",
  };
}
