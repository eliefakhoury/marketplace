/**
 * @module controllers/auth
 *
 * Thin Express request handlers for authentication endpoints.
 *
 * Each handler:
 *   1. Validates the request body using Zod schemas from `@workspace/api-zod`.
 *   2. Delegates all business logic to `services/auth.service.ts`.
 *   3. Formats and sends the HTTP response.
 *
 * No database calls or business logic live here.
 */
import { Request, Response } from "express";
import { RequestOtpBody, VerifyOtpBody } from "@workspace/api-zod";
import { requestOtp, verifyOtp, logout } from "../services/auth.service";
import type { AuthenticatedRequest } from "../middlewares/auth";

// ── POST /auth/otp/request ────────────────────────────────────────────────────

/**
 * Generates and delivers a WhatsApp OTP to the supplied phone number.
 * Returns 500 when OTP delivery fails.
 */
export async function handleOtpRequest(req: Request, res: Response): Promise<void> {
  const parsed = RequestOtpBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  try {
    await requestOtp(parsed.data.phone);
    res.json({ message: "OTP sent via WhatsApp" });
  } catch (err) {
    req.log.error({ err, phone: parsed.data.phone }, "Failed to send WhatsApp OTP");
    res.status(500).json({ error: "Failed to send OTP. Please try again." });
  }
}

// ── POST /auth/otp/verify ─────────────────────────────────────────────────────

/**
 * Validates an OTP and returns a session token + user record.
 * Returns 401 when the code is invalid or has expired.
 */
export async function handleOtpVerify(req: Request, res: Response): Promise<void> {
  const parsed = VerifyOtpBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const referralCode = typeof req.body.referralCode === "string" ? req.body.referralCode : undefined;
  const result = await verifyOtp(parsed.data.phone, parsed.data.otp, referralCode);
  if (!result) {
    res.status(401).json({ error: "Invalid or expired OTP" });
    return;
  }

  req.log.info({ userId: result.user?.id }, "User logged in");

  const { token, user } = result;
  res.json({
    token,
    user: {
      id:        user!.id,
      phone:     user!.phone,
      name:      user!.name,
      email:     user!.email,
      avatarUrl: user!.avatarUrl,
      role:      user!.role,
      isBanned:  user!.isBanned,
      createdAt: user!.createdAt,
    },
  });
}

// ── GET /auth/me ──────────────────────────────────────────────────────────────

/**
 * Returns the authenticated user's profile.
 * Requires: `requireAuth` middleware.
 */
export async function handleGetMe(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  res.json({
    id:                  user.id,
    phone:               user.phone,
    name:                user.name,
    email:               user.email,
    avatarUrl:           user.avatarUrl,
    bio:                 user.bio ?? null,
    contactHours:        user.contactHours ?? null,
    vacationMode:        user.vacationMode,
    vacationMessage:     user.vacationMessage ?? null,
    role:                user.role,
    isBanned:            user.isBanned,
    createdAt:           user.createdAt,
    identityVerifiedAt:  user.identityVerifiedAt  ?? null,
    phoneNameMatched:    user.phoneNameMatched    ?? null,
    phoneRegisteredName: user.phoneRegisteredName ?? null,
  });
}

// ── POST /auth/logout ─────────────────────────────────────────────────────────

/**
 * Destroys the current session.
 * Requires: `requireAuth` middleware.
 */
export async function handleLogout(req: Request, res: Response): Promise<void> {
  const { sessionToken } = req as AuthenticatedRequest;
  await logout(sessionToken);
  res.json({ success: true });
}
