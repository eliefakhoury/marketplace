/**
 * @module routes/users
 *
 * Thin route registrations for user-management endpoints.
 * All business logic lives in `controllers/user.controller.ts`.
 *
 * Bug fixed: this file previously created a new `pino()` instance — it now
 * uses the shared request logger (`req.log`) surfaced by pino-http, which is
 * the correct pattern for per-request structured logging.
 */
import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import {
  handleUpdateMe,
  handleVerifyName,
  handleChangePhone,
  handleGetUserListings,
  handleRegisterDeviceToken,
  handleUnregisterDeviceToken,
  handleBlockUser,
  handleUnblockUser,
  handleReportUser,
  handleGetBlockedUsers,
} from "../controllers/user.controller";
import { db, usersTable, listingsTable, referralsTable, conversationsTable, messagesTable } from "@workspace/db";
import { eq, and, count, sql } from "drizzle-orm";
import { getReferrals } from "../repositories/user.repository";

const router: IRouter = Router();

/** DELETE /users/me — delete own account permanently */
router.delete("/users/me", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as any).user?.id;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  // Soft-delete: anonymise personal data, keep the row for referential integrity
  await db.update(usersTable)
    .set({ name: null, phone: `deleted_${userId}`, avatarUrl: null })
    .where(eq(usersTable.id, userId));
  res.json({ success: true });
});

/** PATCH /users/me — update profile fields */
router.patch("/users/me", requireAuth, handleUpdateMe);

/** POST /users/me/verify-name — save name + run mobile-registry check */
router.post("/users/me/verify-name", requireAuth, handleVerifyName);

/** POST /users/me/change-phone — change WhatsApp number with OTP verification */
router.post("/users/me/change-phone", requireAuth, handleChangePhone);

/** GET /users/me/stats — seller stats: response rate, avg response hours, total sold */
router.get("/users/me/stats", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as any).user?.id;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  try {
    // Total conversations where current user is seller
    const [{ totalConvs }] = await db
      .select({ totalConvs: count() })
      .from(conversationsTable)
      .where(eq(conversationsTable.sellerId, userId));

    const total = Number(totalConvs);

    // Conversations where seller has sent at least 1 message
    const repliedResult = await db.execute(sql`
      SELECT COUNT(DISTINCT c.id) AS replied_count
      FROM conversations c
      WHERE c.seller_id = ${userId}
        AND EXISTS (
          SELECT 1 FROM messages m
          WHERE m.conversation_id = c.id
            AND m.sender_id = ${userId}
        )
    `);
    const repliedRow = (repliedResult.rows as Array<{ replied_count: string }>)[0];
    const replied = repliedRow ? parseInt(repliedRow.replied_count, 10) : 0;

    const responseRate = total > 0 ? Math.round((replied / total) * 100) : null;

    // Average response time in hours (from avgResponseHours column on user)
    const [userRow] = await db
      .select({ avgResponseHours: usersTable.avgResponseHours })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1);
    const avgResponseHours = userRow?.avgResponseHours ?? null;

    // Total sold listings
    const [{ soldCount }] = await db
      .select({ soldCount: count() })
      .from(listingsTable)
      .where(and(eq(listingsTable.userId, userId), eq(listingsTable.status, "sold")));

    res.json({
      responseRate,
      avgResponseHours,
      totalSold: Number(soldCount),
    });
  } catch (err) {
    req.log?.error(err, "users/me/stats query failed");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** GET /users/me/referral — current user's referral info */
router.get("/users/me/referral", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as any).user?.id;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [user] = await db
    .select({ referralCode: usersTable.referralCode, referralCredits: usersTable.referralCredits })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  // Ensure user has a referral code (backfill for existing users)
  let code = user.referralCode;
  if (!code) {
    const [userRow] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    const suffix = (userRow?.phone ?? "").replace(/\D/g, "").slice(-3).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    code = `${suffix}${rand}`;
    await db.update(usersTable).set({ referralCode: code }).where(eq(usersTable.id, userId));
  }

  const [{ total }] = await db
    .select({ total: count() })
    .from(referralsTable)
    .where(eq(referralsTable.referrerId, userId));

  const origin = req.headers.origin ?? `https://${req.headers.host}`;
  res.json({
    code,
    referralLink: `${origin}/login?ref=${code}`,
    totalReferrals: Number(total),
    totalCredits: user.referralCredits ?? 0,
  });
});

/** GET /users/me/referrals — list users referred by current user */
router.get("/users/me/referrals", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as any).user?.id;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const list = await getReferrals(userId);
  res.json(list);
});

/** GET /users/blocked — list users blocked by the current user (must be before /:userId) */
router.get("/users/blocked", requireAuth, handleGetBlockedUsers);

/** GET /users/:userId — public user profile (name, member-since, listing count, trust score) */
router.get("/users/:userId", async (req, res): Promise<void> => {
  const userId = parseInt(String(req.params.userId), 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  const [user] = await db.select({
    id: usersTable.id,
    name: usersTable.name,
    createdAt: usersTable.createdAt,
    identityVerifiedAt: usersTable.identityVerifiedAt,
    avgResponseHours: usersTable.avgResponseHours,
  }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const [{ liveCount }] = await db.select({ liveCount: count() }).from(listingsTable)
    .where(and(eq(listingsTable.userId, userId), eq(listingsTable.status, "live")));

  const [{ soldCount }] = await db.select({ soldCount: count() }).from(listingsTable)
    .where(and(eq(listingsTable.userId, userId), eq(listingsTable.status, "sold")));

  // Fetch average rating from seller ratings table
  const ratingResult = await db.execute(sql`
    SELECT AVG(rating)::numeric(4,2) AS avg_rating, COUNT(*) AS rating_count
    FROM seller_ratings
    WHERE seller_id = ${userId}
  `);
  const ratingRow = (ratingResult.rows as Array<{ avg_rating: string | null; rating_count: string }>)[0];
  const avgRating = ratingRow?.avg_rating != null ? parseFloat(ratingRow.avg_rating) : null;

  // ── Trust score calculation ─────────────────────────────────────────────────
  // Identity verified: +30
  const identityPoints = user.identityVerifiedAt != null ? 30 : 0;

  // Average rating: ≥4.5 → +20, ≥4.0 → +15, ≥3.5 → +10, <3.5 → +0
  let ratingPoints = 0;
  if (avgRating != null) {
    if (avgRating >= 4.5) ratingPoints = 20;
    else if (avgRating >= 4.0) ratingPoints = 15;
    else if (avgRating >= 3.5) ratingPoints = 10;
  }

  // Member duration: ≥1 year → +15, ≥6 months → +10, ≥1 month → +5
  const memberMs = Date.now() - new Date(user.createdAt).getTime();
  const memberDays = memberMs / 86400000;
  let memberPoints = 0;
  if (memberDays >= 365) memberPoints = 15;
  else if (memberDays >= 182) memberPoints = 10;
  else if (memberDays >= 30) memberPoints = 5;

  // Completed listings (sold): 10+ → +15, 5+ → +10, 1+ → +5
  const soldNum = Number(soldCount);
  let soldPoints = 0;
  if (soldNum >= 10) soldPoints = 15;
  else if (soldNum >= 5) soldPoints = 10;
  else if (soldNum >= 1) soldPoints = 5;

  // Response time: Rapide (<1h) → +20, Normal (<4h) → +10, Lent → +0
  const avgHours = user.avgResponseHours;
  let responseLabel: 'Rapide' | 'Normal' | 'Lent' | null = null;
  let responsePoints = 0;
  if (avgHours != null && avgHours > 0) {
    if (avgHours < 1) { responseLabel = 'Rapide'; responsePoints = 20; }
    else if (avgHours < 4) { responseLabel = 'Normal'; responsePoints = 10; }
    else { responseLabel = 'Lent'; responsePoints = 0; }
  }

  const score = Math.min(100, identityPoints + ratingPoints + memberPoints + soldPoints + responsePoints);
  const label: 'Expert' | 'Fiable' | 'Bon' | 'Nouveau' =
    score >= 80 ? 'Expert'
    : score >= 60 ? 'Fiable'
    : score >= 40 ? 'Bon'
    : 'Nouveau';

  res.json({
    id: user.id,
    name: user.name,
    createdAt: user.createdAt,
    liveListings: Number(liveCount),
    trustScore: score,
    trustLabel: label,
    trustBreakdown: {
      identityVerified: identityPoints,
      rating: ratingPoints,
      membership: memberPoints,
      soldListings: soldPoints,
      responseTime: responsePoints,
      avgRating,
      responseLabel,
    },
  });
});

/** GET /users/:userId/listings — public seller profile listings */
router.get("/users/:userId/listings", handleGetUserListings);

/** POST /users/me/device-token — register Expo push token */
router.post("/users/me/device-token", requireAuth, handleRegisterDeviceToken);

/** DELETE /users/me/device-token — unregister push token */
router.delete("/users/me/device-token", requireAuth, handleUnregisterDeviceToken);

/** POST /users/:userId/block — block a user */
router.post("/users/:userId/block", requireAuth, handleBlockUser);

/** DELETE /users/:userId/block — unblock a user */
router.delete("/users/:userId/block", requireAuth, handleUnblockUser);

/** POST /users/:userId/report — report a user */
router.post("/users/:userId/report", requireAuth, handleReportUser);

/** GET /users/:userId/response-time — compute average seller response time */
router.get("/users/:userId/response-time", async (req, res): Promise<void> => {
  const userId = parseInt(String(req.params.userId), 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  try {
    // For each conversation where userId is the seller, find:
    //   - the earliest buyer message (senderId != userId)
    //   - the earliest seller reply AFTER that buyer message (senderId == userId)
    // Then average the time difference in minutes.
    const result = await db.execute(sql`
      WITH buyer_first AS (
        SELECT
          m.conversation_id,
          MIN(m.created_at) AS first_buyer_msg_at
        FROM messages m
        JOIN conversations c ON c.id = m.conversation_id
        WHERE c.seller_id = ${userId}
          AND m.sender_id != ${userId}
        GROUP BY m.conversation_id
      ),
      seller_first_reply AS (
        SELECT
          m.conversation_id,
          MIN(m.created_at) AS first_reply_at
        FROM messages m
        JOIN buyer_first bf ON bf.conversation_id = m.conversation_id
        WHERE m.sender_id = ${userId}
          AND m.created_at > bf.first_buyer_msg_at
        GROUP BY m.conversation_id
      )
      SELECT AVG(EXTRACT(EPOCH FROM (sfr.first_reply_at - bf.first_buyer_msg_at)) / 60) AS avg_minutes
      FROM buyer_first bf
      JOIN seller_first_reply sfr ON sfr.conversation_id = bf.conversation_id
    `);

    const rows = result.rows as Array<{ avg_minutes: string | null }>;
    const raw = rows[0]?.avg_minutes;
    const avgMinutes = raw != null ? parseFloat(raw) : null;

    if (avgMinutes == null || isNaN(avgMinutes)) {
      // No data yet — return a neutral response
      res.json({ avgMinutes: null, label: null });
      return;
    }

    const label =
      avgMinutes < 60 ? 'Rapide'
      : avgMinutes < 240 ? 'Normal'
      : 'Lent';

    res.json({ avgMinutes: Math.round(avgMinutes), label });
  } catch (err) {
    req.log?.error(err, "response-time query failed");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
