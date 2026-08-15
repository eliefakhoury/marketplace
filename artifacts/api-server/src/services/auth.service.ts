/**
 * @module services/auth
 *
 * Business logic for authentication flows:
 *   - OTP generation and WhatsApp delivery
 *   - OTP verification + session creation
 *   - Session validation (used by `requireAuth` middleware)
 *   - Session termination (logout)
 *
 * This service has no Express dependency and can be tested in isolation.
 * All database access is delegated to `repositories/auth.repository.ts`.
 */
import { randomBytes } from "crypto";
import { generateOtp, sendWhatsAppOtp, twilioConfigured } from "../lib/twilio";
import {
  deleteOtpsByPhone,
  insertOtp,
  findValidOtp,
  deleteOtpById,
  findSessionWithUser,
  createSession,
  deleteSessionByToken,
} from "../repositories/auth.repository";
import {
  findUserByPhone,
  createUser,
  findUserByReferralCode,
  recordReferralAndCredit,
} from "../repositories/user.repository";

/** OTP validity window: 10 minutes. */
const OTP_TTL_MS = 10 * 60 * 1000;

/** Session validity window: 30 days. */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// ── OTP ───────────────────────────────────────────────────────────────────────

/**
 * Generates a fresh OTP for `phone`, persists it, and delivers it via WhatsApp.
 *
 * Any previously issued OTPs for this number are deleted first so only one
 * code is active at a time — prevents replay of a code that hasn't expired yet.
 *
 * @throws When OTP delivery fails; the caller should surface a 500 to the client.
 */
export async function requestOtp(phone: string): Promise<void> {
  await deleteOtpsByPhone(phone);

  const otp       = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await insertOtp(phone, otp, expiresAt);
  await sendWhatsAppOtp(phone, otp); // throws on delivery failure
}

/**
 * Verifies an OTP and returns a new session token + user record on success.
 *
 * Flow:
 * 1. Looks up a valid, non-expired OTP matching `phone` + `otp`.
 * 2. Consumes the OTP (deletes it) to prevent replay.
 * 3. Finds or creates the user account for `phone`.
 * 4. Creates a 30-day session and returns the token.
 *
 * @returns `{ token, user }` on success, or `null` when the OTP is invalid/expired.
 */
export async function verifyOtp(
  phone: string,
  otp: string,
  referralCode?: string,
): Promise<{
  token: string;
  user: Awaited<ReturnType<typeof findUserByPhone>>;
} | null> {
  // Dev master code: "000000" always works when Twilio is not configured.
  const devBypass = !twilioConfigured && process.env.NODE_ENV !== "production" && otp === "000000";

  const now    = new Date();
  const record = devBypass ? null : await findValidOtp(phone, otp, now);
  if (!devBypass && !record) return null;

  if (record) await deleteOtpById(record.id);

  const existingUser = await findUserByPhone(phone);
  let isNewUser = false;
  let user = existingUser;
  if (!user) {
    user = await createUser(phone);
    isNewUser = true;
  }

  // Process referral only for new users
  if (isNewUser && referralCode) {
    const referrer = await findUserByReferralCode(referralCode);
    if (referrer && referrer.id !== user!.id) {
      await recordReferralAndCredit(referrer.id, user!.id);
    }
  }

  const token     = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await createSession(user!.id, token, expiresAt);
  return { token, user };
}

// ── Session ───────────────────────────────────────────────────────────────────

/**
 * Validates a bearer token and returns the associated session + user.
 * Used by `requireAuth` middleware to centralise the lookup logic.
 *
 * @returns Session + user, or `null` when the token is invalid or expired.
 */
export async function validateSession(token: string) {
  const row = await findSessionWithUser(token);
  if (!row) return null;
  if (row.session.expiresAt < new Date()) return null;
  return row;
}

/**
 * Destroys the session identified by `token`.
 * Called on user-initiated logout.
 */
export async function logout(token: string): Promise<void> {
  await deleteSessionByToken(token);
}
