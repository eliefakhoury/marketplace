/**
 * @module routes/auth
 *
 * Thin route registrations for authentication endpoints.
 * All business logic lives in `controllers/auth.controller.ts`.
 *
 * Rate limiters are imported from the centralised `middlewares/rateLimiter.ts`
 * instead of being defined inline.
 */
import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import { otpRequestLimiter, otpVerifyLimiter } from "../middlewares/rateLimiter";
import {
  handleOtpRequest,
  handleOtpVerify,
  handleGetMe,
  handleLogout,
} from "../controllers/auth.controller";

const router: IRouter = Router();

/** POST /auth/otp/request — send OTP via WhatsApp */
router.post("/auth/otp/request", otpRequestLimiter, handleOtpRequest);

/** POST /auth/otp/verify — verify OTP, receive session token */
router.post("/auth/otp/verify", otpVerifyLimiter, handleOtpVerify);

/** GET /auth/me — get authenticated user's profile */
router.get("/auth/me", requireAuth, handleGetMe);

/** POST /auth/logout — destroy the current session */
router.post("/auth/logout", requireAuth, handleLogout);

export default router;
