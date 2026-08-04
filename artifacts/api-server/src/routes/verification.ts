import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import {
  isSmileIdConfigured,
  createSmileLink,
  verifyWebhookSignature,
} from "../lib/smileId";
import pino from "pino";

const logger = pino();
const router = Router();

// ── GET /verification/status ────────────────────────────────────────────────
router.get(
  "/verification/status",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;

    res.json({
      configured: isSmileIdConfigured(),
      verified: !!(user.identityVerifiedAt),
      verifiedAt: user.identityVerifiedAt ?? null,
    });
  }
);

// ── POST /verification/start ────────────────────────────────────────────────
router.post(
  "/verification/start",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;

    if (!isSmileIdConfigured()) {
      res.status(503).json({ error: "SmileID not configured" });
      return;
    }

    // Already verified — return success immediately
    if (user.identityVerifiedAt) {
      res.json({ alreadyVerified: true });
      return;
    }

    // Build callback URL from environment
    const host =
      process.env.SMILEID_CALLBACK_HOST ??
      (process.env.REPLIT_DOMAINS
        ? `https://${process.env.REPLIT_DOMAINS.split(",")[0]}`
        : "http://localhost:3000");

    const callbackUrl = `${host}/api/verification/webhook`;

    try {
      const { link, jobId } = await createSmileLink({
        userId: user.id,
        name: user.name ?? `User ${user.id}`,
        phone: user.phone ?? undefined,
        callbackUrl,
      });

      // Persist the jobId so we can correlate the webhook
      await db
        .update(usersTable)
        .set({ smileJobId: jobId })
        .where(eq(usersTable.id, user.id));

      res.json({ link, jobId });
    } catch (err: unknown) {
      logger.error({ err }, "SmileID createSmileLink failed");
      res
        .status(500)
        .json({ error: "Failed to create verification link" });
    }
  }
);

// ── POST /verification/webhook ──────────────────────────────────────────────
// Public endpoint — called by SmileID after verification completes.
router.post("/verification/webhook", async (req, res): Promise<void> => {
  const body = req.body as Record<string, unknown>;

  if (!verifyWebhookSignature(body)) {
    logger.warn("SmileID webhook: invalid signature");
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  const { ResultCode, PartnerParams, Actions } = body as {
    ResultCode?: string;
    PartnerParams?: { user_id?: string; job_id?: string };
    Actions?: Record<string, string>;
  };

  const rawUserId = PartnerParams?.user_id;
  const userId = rawUserId ? parseInt(rawUserId, 10) : null;

  logger.info(
    { ResultCode, userId, jobId: PartnerParams?.job_id },
    "SmileID webhook received"
  );

  // SmileID result codes: 0810 = Passed, 0811 = Tentative pass
  // Also accept if Actions show positive signals
  const passed =
    ResultCode === "0810" ||
    ResultCode === "0811" ||
    Actions?.Verify_ID_Number === "Verified" ||
    Actions?.Return_Personal_Info === "Returned";

  if (passed && userId && !isNaN(userId)) {
    try {
      await db
        .update(usersTable)
        .set({ identityVerifiedAt: new Date() })
        .where(eq(usersTable.id, userId));
      logger.info({ userId }, "SmileID: identity marked as verified");
    } catch (err: unknown) {
      logger.error({ err }, "SmileID webhook: DB update failed");
      res.status(500).json({ error: "DB error" });
      return;
    }
  }

  res.json({ success: true });
});

export default router;
