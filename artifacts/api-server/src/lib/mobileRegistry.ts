import pino from "pino";

const logger = pino();

export interface MobileNameCheckResult {
  matched: boolean;
  registeredName?: string;
  skipped?: boolean;
  error?: string;
}

export function isMobileRegistryConfigured(): boolean {
  return !!(process.env.MOBILE_REGISTRY_API_URL && process.env.MOBILE_REGISTRY_API_KEY);
}

/**
 * Check whether a phone number is registered to the given subscriber name.
 *
 * ── Integration stub ──────────────────────────────────────────────────────────
 * Set MOBILE_REGISTRY_API_URL and MOBILE_REGISTRY_API_KEY in environment secrets
 * when the provider credentials become available.
 *
 * Expected API contract (confirm with provider):
 *   POST  {MOBILE_REGISTRY_API_URL}
 *   Headers: Authorization: Bearer {MOBILE_REGISTRY_API_KEY}
 *             Content-Type: application/json
 *   Body:   { "phone": "+2250700000000", "name": "Amadou Koné" }
 *   200:    { "matched": true,  "registeredName": "KONÉ Amadou" }
 *   200:    { "matched": false, "registeredName": "Other Name"  }
 *
 * The result is always informational — it is stored for admin review and never
 * blocks user sign-up or listing creation.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export async function checkMobileNameMatch(
  phone: string,
  name: string
): Promise<MobileNameCheckResult> {
  if (!isMobileRegistryConfigured()) {
    logger.info(
      { phonePrefix: phone.slice(0, 7) },
      "Mobile registry not configured — skipping name check"
    );
    return { matched: false, skipped: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(process.env.MOBILE_REGISTRY_API_URL!, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.MOBILE_REGISTRY_API_KEY}`,
      },
      body: JSON.stringify({ phone, name }),
    });

    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Mobile registry HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      matched: boolean;
      registeredName?: string;
    };

    logger.info(
      { matched: data.matched, phonePrefix: phone.slice(0, 7) },
      "Mobile name registry check completed"
    );

    return { matched: data.matched, registeredName: data.registeredName };
  } catch (err: unknown) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : "unknown";
    logger.warn(
      { err: msg, phonePrefix: phone.slice(0, 7) },
      "Mobile name registry check failed — treating as skipped"
    );
    return { matched: false, skipped: true, error: msg };
  }
}
