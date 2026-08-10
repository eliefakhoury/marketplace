/**
 * @module middlewares/rateLimiter
 *
 * Centralised rate-limit middleware instances.
 *
 * Previously these were inlined inside `routes/auth.ts`. Moving them here
 * makes them reusable across routes and lets tests skip them by setting
 * NODE_ENV=test.
 *
 * Key design decisions:
 * - `phoneOrIpKey` keys buckets by phone number (from the request body) so a
 *   single user cannot bypass the limit by rotating IP addresses.  Falls back
 *   to the IPv6-normalised IP when no phone is present, using the safe
 *   `ipKeyGenerator` helper to avoid the ERR_ERL_KEY_GEN_IPV6 startup error.
 * - `skip: () => env.isTest` prevents limits from interfering with the
 *   automated test suite while still enforcing them in development and
 *   production.
 */
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { Request } from "express";
import { env } from "../config/env";

/** Keys by phone number when present; falls back to IPv6-safe IP. */
function phoneOrIpKey(req: Request): string {
  const phone = (req.body as Record<string, unknown>)?.phone;
  return typeof phone === "string" && phone
    ? `phone:${phone}`
    : ipKeyGenerator(req.ip ?? "");
}

/**
 * OTP request limiter — 5 sends per phone per 15 minutes.
 * Prevents WhatsApp flooding and account enumeration.
 */
export const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: phoneOrIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives d'envoi. Réessayez dans 15 minutes." },
  skip: () => env.isTest,
});

/**
 * OTP verification limiter — 10 attempts per phone per 15 minutes.
 * Limits brute-force guessing of 6-digit codes.
 */
export const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: phoneOrIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives de vérification. Réessayez dans 15 minutes." },
  skip: () => env.isTest,
});

/**
 * General API limiter — 200 requests per IP per minute.
 * Applied globally; endpoint-specific limiters above are tighter.
 */
export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de requêtes. Veuillez réessayer dans une minute." },
  skip: () => env.isTest,
});
