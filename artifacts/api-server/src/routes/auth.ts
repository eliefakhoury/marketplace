import { Router, type IRouter, type Request } from "express";
import { eq, and, gt } from "drizzle-orm";
import { randomBytes } from "crypto";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { db, usersTable, otpSessionsTable, sessionsTable } from "@workspace/db";
import { RequestOtpBody, VerifyOtpBody } from "@workspace/api-zod";
import { generateOtp, sendWhatsAppOtp } from "../lib/twilio";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

const router: IRouter = Router();

/**
 * OTP request: 5 per phone per 15 minutes — prevents SMS flooding.
 * OTP verify: 10 per phone per 15 minutes — prevents brute force of 6-digit codes.
 */
const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  // Key by phone number so one user can't get more attempts by rotating IPs,
  // but fall back to the safe IPv6-normalised IP key when phone is absent.
  keyGenerator: (req: Request) => {
    const phone = (req.body as any)?.phone as string | undefined;
    return phone ? `phone:${phone}` : ipKeyGenerator(req.ip ?? "");
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives d'envoi. Réessayez dans 15 minutes." },
  skip: () => process.env.NODE_ENV === "test",
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req: Request) => {
    const phone = (req.body as any)?.phone as string | undefined;
    return phone ? `phone:${phone}` : ipKeyGenerator(req.ip ?? "");
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives de vérification. Réessayez dans 15 minutes." },
  skip: () => process.env.NODE_ENV === "test",
});

// POST /auth/otp/request
router.post("/auth/otp/request", otpRequestLimiter, async (req, res): Promise<void> => {
  const parsed = RequestOtpBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { phone } = parsed.data;

  // Delete any existing OTPs for this phone
  await db.delete(otpSessionsTable).where(eq(otpSessionsTable.phone, phone));

  const otp = generateOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  await db.insert(otpSessionsTable).values({ phone, otp, expiresAt });

  try {
    await sendWhatsAppOtp(phone, otp);
  } catch (err) {
    req.log.error({ err, phone }, "Failed to send WhatsApp OTP");
    res.status(500).json({ error: "Failed to send OTP. Please try again." });
    return;
  }

  res.json({ message: "OTP sent via WhatsApp" });
});

// POST /auth/otp/verify
router.post("/auth/otp/verify", otpVerifyLimiter, async (req, res): Promise<void> => {
  const parsed = VerifyOtpBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { phone, otp } = parsed.data;
  const now = new Date();

  const [otpRecord] = await db
    .select()
    .from(otpSessionsTable)
    .where(
      and(
        eq(otpSessionsTable.phone, phone),
        eq(otpSessionsTable.otp, otp),
        gt(otpSessionsTable.expiresAt, now),
      ),
    )
    .limit(1);

  if (!otpRecord) {
    res.status(401).json({ error: "Invalid or expired OTP" });
    return;
  }

  // Delete used OTP
  await db.delete(otpSessionsTable).where(eq(otpSessionsTable.id, otpRecord.id));

  // Find or create user
  let [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.phone, phone))
    .limit(1);

  if (!user) {
    const [newUser] = await db
      .insert(usersTable)
      .values({ phone })
      .returning();
    user = newUser;
  }

  // Create session (30 days)
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await db.insert(sessionsTable).values({ userId: user.id, token, expiresAt });

  req.log.info({ userId: user.id }, "User logged in");
  res.json({
    token,
    user: {
      id: user.id,
      phone: user.phone,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      role: user.role,
      isBanned: user.isBanned,
      createdAt: user.createdAt,
    },
  });
});

// GET /auth/me
router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  res.json({
    id: user.id,
    phone: user.phone,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role,
    isBanned: user.isBanned,
    createdAt: user.createdAt,
    identityVerifiedAt: user.identityVerifiedAt ?? null,
    phoneNameMatched: user.phoneNameMatched ?? null,
    phoneRegisteredName: user.phoneRegisteredName ?? null,
  });
});

// POST /auth/logout
router.post("/auth/logout", requireAuth, async (req, res): Promise<void> => {
  const token = (req as AuthenticatedRequest).sessionToken;
  await db.delete(sessionsTable).where(eq(sessionsTable.token, token));
  res.json({ success: true });
});

export default router;
