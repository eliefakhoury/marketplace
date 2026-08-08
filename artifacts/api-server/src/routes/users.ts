import { Router, type IRouter } from "express";
import { eq, and, gt } from "drizzle-orm";
import { db, usersTable, listingsTable, deviceTokensTable, blocksTable, reportsTable, otpSessionsTable } from "@workspace/db";
import { UpdateMeBody } from "@workspace/api-zod";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { checkMobileNameMatch } from "../lib/mobileRegistry";
import pino from "pino";

const logger = pino();

const router: IRouter = Router();

// PATCH /users/me
router.patch("/users/me", requireAuth, async (req, res): Promise<void> => {
  const parsed = UpdateMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = (req as AuthenticatedRequest).user;
  const { name, email, avatarUrl } = parsed.data;

  const [updated] = await db
    .update(usersTable)
    .set({
      ...(name !== undefined && { name }),
      ...(email !== undefined && { email }),
      ...(avatarUrl !== undefined && { avatarUrl }),
    })
    .where(eq(usersTable.id, user.id))
    .returning();

  res.json({
    id: updated.id,
    phone: updated.phone,
    name: updated.name,
    email: updated.email,
    avatarUrl: updated.avatarUrl,
    role: updated.role,
    isBanned: updated.isBanned,
    createdAt: updated.createdAt,
  });
});

// POST /users/me/verify-name ─────────────────────────────────────────────────
// Called during onboarding: saves the user's name and runs a mobile-registry
// check to confirm the number is registered to that name.
// Always returns 200 — the result is informational and never blocks sign-up.
router.post("/users/me/verify-name", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const name = String(req.body?.name ?? "").trim();

  if (!name) {
    res.status(400).json({ error: "name is required" });
    return;
  }

  // 1. Persist name immediately so the user is never stuck name-less
  await db.update(usersTable).set({ name }).where(eq(usersTable.id, user.id));

  // 2. Run mobile registry check (non-blocking — errors are caught internally)
  const result = await checkMobileNameMatch(user.phone, name);

  // 3. Save result for admin review (best-effort — never fails the request)
  try {
    await db
      .update(usersTable)
      .set({
        phoneNameMatched: result.skipped ? null : result.matched,
        phoneNameCheckedAt: result.skipped ? null : new Date(),
        phoneRegisteredName: result.registeredName ?? null,
      })
      .where(eq(usersTable.id, user.id));
  } catch (err) {
    logger.warn({ err, userId: user.id }, "Failed to persist mobile name check result");
  }

  logger.info(
    { userId: user.id, matched: result.matched, skipped: result.skipped },
    "Mobile name verification completed"
  );

  res.json({
    matched: result.matched,
    registeredName: result.registeredName ?? null,
    skipped: result.skipped ?? false,
  });
});

// POST /users/me/change-name ──────────────────────────────────────────────────
// OTP-gated name change: sends code to the user's own phone, verifies it, then
// updates the name and re-runs the mobile-registry cross-check.
router.post("/users/me/change-name", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const { otp, newName } = req.body as { otp?: string; newName?: string };

  const name = String(newName ?? "").trim();
  if (!name) {
    res.status(400).json({ error: "newName est requis" });
    return;
  }
  if (!otp || otp.trim().length < 4) {
    res.status(400).json({ error: "otp est requis" });
    return;
  }

  // Validate OTP against the user's own phone
  const now = new Date();
  const [otpRecord] = await db
    .select()
    .from(otpSessionsTable)
    .where(
      and(
        eq(otpSessionsTable.phone, user.phone),
        eq(otpSessionsTable.otp, otp.trim()),
        gt(otpSessionsTable.expiresAt, now),
      )
    )
    .limit(1);

  if (!otpRecord) {
    res.status(401).json({ error: "Code invalide ou expiré. Veuillez réessayer." });
    return;
  }

  // Consume OTP
  await db.delete(otpSessionsTable).where(eq(otpSessionsTable.id, otpRecord.id));

  // Update name
  await db.update(usersTable).set({ name }).where(eq(usersTable.id, user.id));

  // Re-run mobile registry check (non-blocking)
  const result = await checkMobileNameMatch(user.phone, name);
  try {
    await db.update(usersTable).set({
      phoneNameMatched: result.skipped ? null : result.matched,
      phoneNameCheckedAt: result.skipped ? null : new Date(),
      phoneRegisteredName: result.registeredName ?? null,
    }).where(eq(usersTable.id, user.id));
  } catch (err) {
    logger.warn({ err, userId: user.id }, "Failed to persist mobile name check after name change");
  }

  logger.info({ userId: user.id, newName: name }, "User changed name via OTP verification");
  res.json({ success: true, name });
});

// GET /users/:userId/listings
router.get("/users/:userId/listings", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const userId = parseInt(raw, 10);
  if (isNaN(userId)) {
    res.status(400).json({ error: "Invalid userId" });
    return;
  }

  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;

  const listings = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.userId, userId), eq(listingsTable.status, "live")))
    .limit(limit)
    .offset(offset);

  const [{ count }] = await db
    .select({ count: db.$count(listingsTable, and(eq(listingsTable.userId, userId), eq(listingsTable.status, "live"))) })
    .from(listingsTable);

  res.json({
    items: listings,
    total: Number(count),
    page,
    limit,
  });
});

// POST /users/me/device-token  — mobile app registers its Expo push token
router.post("/users/me/device-token", requireAuth, async (req, res): Promise<void> => {
  const user  = (req as AuthenticatedRequest).user;
  const { token, platform } = req.body ?? {};
  if (!token || typeof token !== "string") {
    res.status(400).json({ error: "token is required" });
    return;
  }
  // Upsert: if the token already exists for another user it gets re-assigned
  await db
    .insert(deviceTokensTable)
    .values({ userId: user.id, token, platform: platform ?? null })
    .onConflictDoUpdate({
      target: deviceTokensTable.token,
      set: { userId: user.id, platform: platform ?? null },
    });
  res.json({ ok: true });
});

// DELETE /users/me/device-token  — mobile app unregisters on logout
router.delete("/users/me/device-token", requireAuth, async (req, res): Promise<void> => {
  const user  = (req as AuthenticatedRequest).user;
  const { token } = req.body ?? {};
  if (!token) { res.status(400).json({ error: "token is required" }); return; }
  await db
    .delete(deviceTokensTable)
    .where(and(eq(deviceTokensTable.token, token), eq(deviceTokensTable.userId, user.id)));
  res.json({ ok: true });
});

// POST /users/:userId/block
router.post("/users/:userId/block", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const targetId = parseInt(String(req.params.userId), 10);
  if (isNaN(targetId)) { res.status(400).json({ error: "Invalid userId" }); return; }
  if (targetId === user.id) { res.status(400).json({ error: "Cannot block yourself" }); return; }
  await db.insert(blocksTable).values({ blockerId: user.id, blockedId: targetId }).onConflictDoNothing();
  res.json({ success: true });
});

// DELETE /users/:userId/block
router.delete("/users/:userId/block", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const targetId = parseInt(String(req.params.userId), 10);
  if (isNaN(targetId)) { res.status(400).json({ error: "Invalid userId" }); return; }
  await db.delete(blocksTable).where(and(eq(blocksTable.blockerId, user.id), eq(blocksTable.blockedId, targetId)));
  res.json({ success: true });
});

// POST /users/:userId/report
router.post("/users/:userId/report", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const targetId = parseInt(String(req.params.userId), 10);
  if (isNaN(targetId)) { res.status(400).json({ error: "Invalid userId" }); return; }
  if (targetId === user.id) { res.status(400).json({ error: "Cannot report yourself" }); return; }
  const reason = String(req.body?.reason ?? "").trim();
  if (!reason) { res.status(400).json({ error: "reason required" }); return; }
  const rawConvId = req.body?.conversationId;
  const conversationId = rawConvId != null ? parseInt(String(rawConvId), 10) : null;
  if (conversationId !== null && isNaN(conversationId)) {
    res.status(400).json({ error: "Invalid conversationId" });
    return;
  }
  await db.insert(reportsTable).values({
    reporterId: user.id,
    reportedId: targetId,
    ...(conversationId ? { conversationId } : {}),
    reason,
  });
  res.json({ success: true });
});

export default router;
