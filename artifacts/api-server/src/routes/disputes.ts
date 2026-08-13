import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, disputesTable, usersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";

const router: IRouter = Router();

// POST /disputes — create a new dispute (auth required)
router.post("/disputes", requireAuth, async (req, res): Promise<void> => {
  const authReq = req as AuthenticatedRequest;
  const reporterId = authReq.user.id;
  const { reportedId, listingId, conversationId, reason, details } = req.body ?? {};

  if (!reportedId || typeof reportedId !== "number") {
    res.status(400).json({ error: "reportedId is required and must be a number" });
    return;
  }
  if (!reason || typeof reason !== "string" || !reason.trim()) {
    res.status(400).json({ error: "reason is required" });
    return;
  }
  if (reporterId === reportedId) {
    res.status(400).json({ error: "You cannot dispute yourself" });
    return;
  }

  const [dispute] = await db
    .insert(disputesTable)
    .values({
      reporterId,
      reportedId,
      listingId: listingId ?? null,
      conversationId: conversationId ?? null,
      reason: reason.trim(),
      details: details ? String(details).trim() : null,
    })
    .returning();

  // Notify admins — find all admins and notify them
  try {
    const admins = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.role, "admin"));

    for (const admin of admins) {
      await createNotification({
        userId: admin.id,
        type: "system",
        title: "Nouveau litige signalé",
        body: `Un litige a été ouvert : ${reason.trim().slice(0, 80)}`,
        url: "/admin",
      }).catch(() => {});
    }
  } catch {
    // Non-blocking — dispute was already created
  }

  res.status(201).json(dispute);
});

// GET /disputes/my — list own reported disputes (auth required)
router.get("/disputes/my", requireAuth, async (req, res): Promise<void> => {
  const authReq = req as AuthenticatedRequest;
  const reporterId = authReq.user.id;

  const rows = await db
    .select()
    .from(disputesTable)
    .where(eq(disputesTable.reporterId, reporterId))
    .orderBy(desc(disputesTable.createdAt))
    .limit(50);

  res.json(rows);
});

export default router;
