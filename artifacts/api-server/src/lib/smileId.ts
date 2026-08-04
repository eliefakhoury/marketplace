import crypto from "node:crypto";

const SANDBOX_URL = "https://testapi.smileidentity.com/v1";
const PROD_URL = "https://api.smileidentity.com/v1";

export function getBaseUrl(): string {
  return process.env.SMILEID_ENV === "production" ? PROD_URL : SANDBOX_URL;
}

export function isSmileIdConfigured(): boolean {
  return !!(process.env.SMILEID_PARTNER_ID && process.env.SMILEID_API_KEY);
}

function generateSignature(timestamp: string): string {
  const partnerId = process.env.SMILEID_PARTNER_ID!;
  const apiKey = process.env.SMILEID_API_KEY!;
  return crypto
    .createHmac("sha256", apiKey)
    .update(`${timestamp}${partnerId}`)
    .digest("base64");
}

export async function createSmileLink(params: {
  userId: number;
  name: string;
  phone?: string;
  callbackUrl: string;
}): Promise<{ link: string; jobId: string }> {
  const partnerId = process.env.SMILEID_PARTNER_ID!;
  const timestamp = new Date().toISOString();
  const signature = generateSignature(timestamp);
  const jobId = crypto.randomUUID();

  const body = {
    partner_id: partnerId,
    timestamp,
    signature,
    name: params.name || `User ${params.userId}`,
    phone_number: params.phone ?? undefined,
    callback_url: params.callbackUrl,
    partner_params: {
      user_id: String(params.userId),
      job_id: jobId,
      job_type: 1, // Biometric KYC
    },
  };

  const res = await fetch(`${getBaseUrl()}/smile_links`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`SmileID API error ${res.status}: ${err}`);
  }

  const data = (await res.json()) as { link: string };
  return { link: data.link, jobId };
}

export function verifyWebhookSignature(
  body: Record<string, unknown>
): boolean {
  if (!isSmileIdConfigured()) return true; // nothing to verify when not configured
  const { timestamp, signature } = body as {
    timestamp?: string;
    signature?: string;
  };
  if (!timestamp || !signature) return false;
  const expected = generateSignature(timestamp);
  return signature === expected;
}
