import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, notificationsTable, usersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

// ── Notification preference types ────────────────────────────────────────────
export interface NotificationPrefs {
  listing_expiry: boolean;   // Warning when listing is about to expire
  boost_expiry: boolean;     // Warning when boost expires in ~24 h
  messages: boolean;         // New conversation messages
  offers: boolean;           // New dealer offers received
  availability: boolean;     // Availability alerts on watched listings
}

const DEFAULT_PREFS: NotificationPrefs = {
  listing_expiry: true,
  boost_expiry: true,
  messages: true,
  offers: true,
  availability: true,
};

export function parseNotifPrefs(raw: string | null | undefined): NotificationPrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try { return { ...DEFAULT_PREFS, ...JSON.parse(raw) }; }
  catch { return { ...DEFAULT_PREFS }; }
}

const router: IRouter = Router();

// GET /notifications — get the user's 30 most recent notifications
router.get("/notifications", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const rows = await db
    .select()
    .from(notificationsTable)
    .where(eq(notificationsTable.userId, user.id))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(30);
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

export default router;
