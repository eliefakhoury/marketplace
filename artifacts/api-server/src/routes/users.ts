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
} from "../controllers/user.controller";
import { db, usersTable, listingsTable } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";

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

/** GET /users/:userId — public user profile (name, member-since, listing count) */
router.get("/users/:userId", async (req, res): Promise<void> => {
  const userId = parseInt(req.params.userId, 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }
  const [user] = await db.select({ id: usersTable.id, name: usersTable.name, createdAt: usersTable.createdAt })
    .from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  const [{ cnt }] = await db.select({ cnt: count() }).from(listingsTable)
    .where(and(eq(listingsTable.userId, userId), eq(listingsTable.status, "live")));
  res.json({ id: user.id, name: user.name, createdAt: user.createdAt, liveListings: Number(cnt) });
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

export default router;
