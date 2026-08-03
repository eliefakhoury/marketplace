import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, pushSubscriptionsTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

const router: IRouter = Router();

// POST /push/subscribe — browser registers its Web Push subscription
router.post("/push/subscribe", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const { endpoint, p256dh, auth } = req.body ?? {};

  if (!endpoint || !p256dh || !auth) {
    res.status(400).json({ error: "endpoint, p256dh and auth are required" });
    return;
  }

  // Upsert — if this endpoint exists for another user, reassign it
  await db
    .insert(pushSubscriptionsTable)
    .values({ userId: user.id, endpoint, p256dh, auth })
    .onConflictDoUpdate({
      target: pushSubscriptionsTable.endpoint,
      set: { userId: user.id, p256dh, auth },
    });

  res.json({ ok: true });
});

// DELETE /push/subscribe — browser unsubscribes (e.g. on logout)
router.delete("/push/subscribe", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const { endpoint } = req.body ?? {};

  if (!endpoint) {
    res.status(400).json({ error: "endpoint is required" });
    return;
  }

  await db
    .delete(pushSubscriptionsTable)
    .where(
      and(
        eq(pushSubscriptionsTable.endpoint, endpoint),
        eq(pushSubscriptionsTable.userId, user.id),
      ),
    );

  res.json({ ok: true });
});

export default router;
