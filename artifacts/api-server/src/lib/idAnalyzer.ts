import crypto from "node:crypto";

const API_BASE = "https://api2.idanalyzer.com";

export function isIdAnalyzerConfigured(): boolean {
  return !!process.env.IDANALYZER_API_KEY;
}

/**
 * Create a Docupass hosted-verification session.
 * Returns the URL the seller opens to verify their identity.
 */
export async function createDocupassLink(params: {
  userId: number;
  language?: string;
}): Promise<{ url: string; transactionId: string }> {
  const apiKey = process.env.IDANALYZER_API_KEY!;

  const body: Record<string, string | number> = {
    version: "3",
    customData: String(params.userId),
    language: params.language ?? "fr",
  };

  // Optional: attach a specific KYC profile configured in the portal
  if (process.env.IDANALYZER_PROFILE) {
    body.profile = process.env.IDANALYZER_PROFILE;
  }

  const res = await fetch(`${API_BASE}/docupass`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`IDAnalyzer API error ${res.status}: ${err}`);
  }

  const data = (await res.json()) as {
    url?: string;
    docupassId?: string;
    transactionId?: string;
    error?: { message?: string };
  };

  if (!data.url) {
    throw new Error(
      `IDAnalyzer: no URL in response — ${data.error?.message ?? JSON.stringify(data)}`
    );
  }

  // IDAnalyzer returns docupassId as the session identifier
  const transactionId = data.docupassId ?? data.transactionId ?? crypto.randomUUID();
  return { url: data.url, transactionId };
}

/**
 * Verify the HMAC-SHA256 signature on an incoming IDAnalyzer webhook.
 *
 * IDAnalyzer signs with:
 *   v1=HEX( HMAC_SHA256( webhookSecret, timestamp + "." + rawBody ) )
 *
 * Requires the raw request body bytes — do NOT pass re-serialised JSON.
 * Returns true when unconfigured (no secret) so dev/test never hard-fails.
 */
export function verifyIdaWebhookSignature(
  rawBody: Buffer | string,
  signature: string | undefined,
  timestamp: string | undefined
): boolean {
  const secret = process.env.IDANALYZER_WEBHOOK_SECRET;
  if (!secret) return true; // unconfigured → accept (dev/staging only)

  if (!signature || !timestamp) return false;

  // Reject replays older than 5 minutes
  const ts = parseInt(timestamp, 10);
  if (isNaN(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const payload = `${timestamp}.${typeof rawBody === "string" ? rawBody : rawBody.toString("utf8")}`;
  const expected =
    "v1=" +
    crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex");

  // Constant-time comparison
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}
