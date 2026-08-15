import { Router, type IRouter } from "express";
import { eq, and, desc } from "drizzle-orm";
import { db, notificationsTable, usersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

// ── Notification preference types ────────────────────────────────────────────
// Re-exported from lib so background jobs can import without circular deps.
import { parseNotifPrefs, type NotificationPrefs } from "../lib/notificationPrefs";
export type { NotificationPrefs } from "../lib/notificationPrefs";
export { parseNotifPrefs } from "../lib/notificationPrefs";

const router: IRouter = Router();

// GET /notifications — get the user's most recent notifications
router.get("/notifications", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const limit = Math.min(100, Number(req.query['limit'] ?? 50));
  const offset = Math.max(0, Number(req.query['offset'] ?? 0));
  const rows = await db
    .select()
    .from(notificationsTable)
    .where(eq(notificationsTable.userId, user.id))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(limit)
    .offset(offset);
  res.json(rows);
});

// POST /notifications/read-all — mark all as read
router.post("/notifications/read-all", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  await db
    .update(notificationsTable)
    .set({ read: true })
    .where(eq(notificationsTable.userId, user.id));
  res.json({ success: true });
});

// ── GET /notifications/prefs ─────────────────────────────────────────────────
router.get("/notifications/prefs", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const [row] = await db
    .select({ notificationPrefs: usersTable.notificationPrefs })
    .from(usersTable)
    .where(eq(usersTable.id, user.id))
    .limit(1);
  res.json(parseNotifPrefs(row?.notificationPrefs));
});

// ── PATCH /notifications/prefs ───────────────────────────────────────────────
router.patch("/notifications/prefs", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const body = req.body as Partial<NotificationPrefs>;

  const [current] = await db
    .select({ notificationPrefs: usersTable.notificationPrefs })
    .from(usersTable)
    .where(eq(usersTable.id, user.id))
    .limit(1);

  const merged: NotificationPrefs = { ...parseNotifPrefs(current?.notificationPrefs), ...body };

  await db
    .update(usersTable)
    .set({ notificationPrefs: JSON.stringify(merged) })
    .where(eq(usersTable.id, user.id));

  res.json(merged);
});

// DELETE /notifications/:id — delete a single notification (own only)
router.delete("/notifications/:id", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [deleted] = await db
    .delete(notificationsTable)
    .where(and(eq(notificationsTable.id, id), eq(notificationsTable.userId, user.id)))
    .returning();
  if (!deleted) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ success: true });
});

export default router;
