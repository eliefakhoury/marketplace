import crypto from "node:crypto";

const API_BASE = "https://api2.idanalyzer.com";

export function isIdAnalyzerConfigured(): boolean {
  return !!process.env.IDANALYZER_API_KEY;
}

/** Strip a data-URL prefix (data:image/jpeg;base64,...) leaving only the raw base64 string */
function toBase64(input: string): string {
  const comma = input.indexOf(",");
  return comma !== -1 ? input.slice(comma + 1) : input;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Pick the highest-confidence value for a given field key from the IDAnalyzer data object */
function pickField(
  data: Record<string, { value: string; confidence: number }[]> | undefined,
  key: string
): string | undefined {
  const entries = data?.[key];
  if (!entries?.length) return undefined;
  return entries.reduce((best, cur) =>
    cur.confidence > best.confidence ? cur : best
  ).value || undefined;
}

/** Extract a human-readable name from IDAnalyzer scan data */
export function extractName(
  data: Record<string, { value: string; confidence: number }[]> | undefined
): string {
  const first = pickField(data, "firstName");
  const last = pickField(data, "lastName");
  if (first || last) return [first, last].filter(Boolean).join(" ");
  return pickField(data, "fullName") ?? "";
}

/**
 * Loose name match: at least 50 % of the shorter name's tokens must appear
 * inside the longer name's tokens. Handles all-caps, accent differences,
 * different ordering (common on West-African documents).
 */
export function fuzzyNameMatch(nameA: string, nameB: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z\s]/g, "")
      .split(/\s+/)
      .filter((t) => t.length > 1);

  const tokA = norm(nameA);
  const tokB = norm(nameB);
  if (!tokA.length || !tokB.length) return false;

  const [shorter, longer] =
    tokA.length <= tokB.length ? [tokA, tokB] : [tokB, tokA];

  const hits = shorter.filter((t) =>
    longer.some((lt) => lt.includes(t) || t.includes(lt))
  );
  return hits.length / shorter.length >= 0.5;
}

// ── Scan types ────────────────────────────────────────────────────────────────

export interface ScanResult {
  transactionId: string;
  decision: "accept" | "review" | "reject" | "error";
  firstName?: string;
  lastName?: string;
  fullName?: string;
  resolvedName: string;
  biometricScore?: number;
  warnings: string[];
}

// ── API calls ─────────────────────────────────────────────────────────────────

/**
 * Verify an ID document + selfie with biometric face matching.
 * Uses the configured KYC profile (or security_medium as fallback).
 */
export async function scanForVerification(params: {
  idFront: string;      // data-URL or base64
  idBack?: string;
  selfie: string;
}): Promise<ScanResult> {
  const apiKey = process.env.IDANALYZER_API_KEY!;
  const profile = process.env.IDANALYZER_PROFILE ?? "security_low";

  const body: Record<string, string> = {
    profile,
    document: toBase64(params.idFront),
    face:     toBase64(params.selfie),
  };
  if (params.idBack) body.documentBack = toBase64(params.idBack);

  const res = await fetch(`${API_BASE}/scan`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify(body),
  });

  const json = (await res.json()) as {
    transactionId?: string;
    decision?: string;
    data?: Record<string, { value: string; confidence: number }[]>;
    biometric?: { score?: number };
    warning?: { code?: string; description?: string }[];
    error?: { message?: string };
  };

  if (!res.ok || json.error) {
    throw new Error(
      `IDAnalyzer scan error ${res.status}: ${json.error?.message ?? JSON.stringify(json)}`
    );
  }

  // Intentionally do NOT log the full scan response here — it contains PII
  // (name, DOB, document numbers). Diagnostics: log only non-sensitive metadata.
  console.info("[IDAnalyzer] scan ok — decision:", json.decision, "| warnings:", (json.warning ?? []).length);

  const resolvedName = extractName(json.data);
  return {
    transactionId: json.transactionId ?? crypto.randomUUID(),
    decision: (json.decision as ScanResult["decision"]) ?? "reject",
    firstName: pickField(json.data, "firstName"),
    lastName: pickField(json.data, "lastName"),
    fullName: pickField(json.data, "fullName"),
    resolvedName,
    biometricScore: json.biometric?.score,
    warnings: (json.warning ?? []).map((w) => w.description ?? w.code ?? ""),
  };
}

/**
 * OCR-only scan for a vehicle registration document (carte grise).
 * Uses security_none — no biometric check, just field extraction.
 */
export async function scanCarteGrise(params: {
  image: string;
}): Promise<ScanResult> {
  const apiKey = process.env.IDANALYZER_API_KEY!;

  const res = await fetch(`${API_BASE}/scan`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify({ profile: "security_none", document: toBase64(params.image) }),
  });

  const json = (await res.json()) as {
    transactionId?: string;
    decision?: string;
    data?: Record<string, { value: string; confidence: number }[]>;
    warning?: { code?: string; description?: string }[];
    error?: { message?: string };
  };

  if (!res.ok || json.error) {
    throw new Error(
      `IDAnalyzer carte-grise scan error ${res.status}: ${json.error?.message ?? JSON.stringify(json)}`
    );
  }

  // Non-PII summary only — document numbers are identity data, do not log.
  console.info("[IDAnalyzer] carte-grise scan ok — decision:", json.decision, "| warnings:", (json.warning ?? []).length);

  const resolvedName = extractName(json.data);
  return {
    transactionId: json.transactionId ?? crypto.randomUUID(),
    decision: (json.decision as ScanResult["decision"]) ?? "review",
    resolvedName,
    firstName: pickField(json.data, "firstName"),
    lastName: pickField(json.data, "lastName"),
    fullName: pickField(json.data, "fullName"),
    warnings: (json.warning ?? []).map((w) => w.description ?? w.code ?? ""),
  };
}

// ── Webhook signature ─────────────────────────────────────────────────────────

/**
 * Verify HMAC-SHA256 signature on an incoming IDAnalyzer webhook.
 * Signed payload: timestamp + "." + rawBody
 * Returns true when unconfigured (dev/test never hard-fails).
 */
export function verifyIdaWebhookSignature(
  rawBody: Buffer | string,
  signature: string | undefined,
  timestamp: string | undefined
): boolean {
  const secret = process.env.IDANALYZER_WEBHOOK_SECRET;
  if (!secret) return true;
  if (!signature || !timestamp) return false;

  const ts = parseInt(timestamp, 10);
  if (isNaN(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const payload = `${timestamp}.${
    typeof rawBody === "string" ? rawBody : rawBody.toString("utf8")
  }`;
  const expected =
    "v1=" +
    crypto.createHmac("sha256", secret).update(payload).digest("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expected)
    );
  } catch {
    return false;
  }
}
