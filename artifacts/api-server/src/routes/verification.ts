import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import {
  isIdAnalyzerConfigured,
  createDocupassLink,
  verifyIdaWebhookSignature,
} from "../lib/idAnalyzer";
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
      configured: isIdAnalyzerConfigured(),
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

    if (!isIdAnalyzerConfigured()) {
      res.status(503).json({ error: "IDAnalyzer not configured" });
      return;
    }

    // Already verified — return success immediately
    if (user.identityVerifiedAt) {
      res.json({ alreadyVerified: true });
      return;
    }

    try {
      const { url, transactionId } = await createDocupassLink({
        userId: user.id,
      });

      // Persist the session ID so we can correlate the webhook
      await db
        .update(usersTable)
        .set({ smileJobId: transactionId }) // reuse existing column
        .where(eq(usersTable.id, user.id));

      res.json({ link: url, transactionId });
    } catch (err: unknown) {
      logger.error({ err }, "IDAnalyzer createDocupassLink failed");
      res.status(500).json({ error: "Failed to create verification link" });
    }
  }
);

// ── POST /verification/webhook ──────────────────────────────────────────────
// Public endpoint — called by IDAnalyzer after verification completes.
// IDAnalyzer requires an HTTP 200 within 10 s; ack immediately, process inline.
router.post("/verification/webhook", async (req, res): Promise<void> => {
  const rawBody = (req as import("express").Request & { rawBody?: Buffer }).rawBody;
  const signature = req.headers["x-ida-signature"] as string | undefined;
  const timestamp = req.headers["x-ida-timestamp"] as string | undefined;

  if (!verifyIdaWebhookSignature(rawBody ?? Buffer.alloc(0), signature, timestamp)) {
    logger.warn("IDAnalyzer webhook: invalid signature");
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  const body = req.body as {
    event?: string;
    transactionId?: string;
    decision?: string;
    data?: { customData?: string };
  };

  logger.info(
    { event: body.event, transactionId: body.transactionId, decision: body.decision },
    "IDAnalyzer webhook received"
  );

  // Only act on the conclusive event
  if (body.event !== "docupass_conclusive") {
    res.json({ success: true });
    return;
  }

  // decision "accept" or "review" both count as verified
  const passed = body.decision === "accept" || body.decision === "review";
  const rawUserId = body.data?.customData;
  const userId = rawUserId ? parseInt(rawUserId, 10) : null;

  if (passed && userId && !isNaN(userId)) {
    try {
      await db
        .update(usersTable)
        .set({ identityVerifiedAt: new Date() })
        .where(eq(usersTable.id, userId));
      logger.info({ userId }, "IDAnalyzer: identity marked as verified");
    } catch (err: unknown) {
      logger.error({ err }, "IDAnalyzer webhook: DB update failed");
      res.status(500).json({ error: "DB error" });
      return;
    }
  }

  res.json({ success: true });
});

export default router;
