import { Router, type IRouter } from "express";
import { eq, and, desc } from "drizzle-orm";
import {
  db,
  procurationsTable,
  listingsTable,
  usersTable,
} from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";
import { sendSms } from "../lib/twilio";

const router: IRouter = Router();

// ── helpers ──────────────────────────────────────────────────────────────────

async function enrichProcuration(p: typeof procurationsTable.$inferSelect) {
  const [listing] = await db
    .select({ id: listingsTable.id, title: listingsTable.title })
    .from(listingsTable)
    .where(eq(listingsTable.id, p.listingId))
    .limit(1);

  const [seller] = await db
    .select({ id: usersTable.id, name: usersTable.name, phone: usersTable.phone })
    .from(usersTable)
    .where(eq(usersTable.id, p.sellerId))
    .limit(1);

  return { ...p, listing: listing ?? null, seller: seller ?? null };
}

// ── GET /procurations  — admin: all procurations ──────────────────────────────
router.get("/procurations", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin only" });
    return;
  }

  const rows = await db
    .select()
    .from(procurationsTable)
    .orderBy(desc(procurationsTable.createdAt));

  const enriched = await Promise.all(rows.map(enrichProcuration));
  res.json(enriched);
});

// ── GET /procurations/my  — seller: own procurations ─────────────────────────
router.get("/procurations/my", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  const rows = await db
    .select()
    .from(procurationsTable)
    .where(eq(procurationsTable.sellerId, user.id))
    .orderBy(desc(procurationsTable.createdAt));

  const enriched = await Promise.all(rows.map(enrichProcuration));
  res.json(enriched);
});

// ── POST /procurations/:id/send  — admin sends procuration to seller ──────────
router.post("/procurations/:id/send", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin only" });
    return;
  }

  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [proc] = await db
    .select()
    .from(procurationsTable)
    .where(eq(procurationsTable.id, id))
    .limit(1);
  if (!proc) { res.status(404).json({ error: "Procuration not found" }); return; }
  if (proc.status === "signed") {
    res.status(409).json({ error: "Already signed — cannot re-send" });
    return;
  }

  const [updated] = await db
    .update(procurationsTable)
    .set({ status: "sent", sentAt: new Date(), adminId: user.id })
    .where(eq(procurationsTable.id, id))
    .returning();

  const [listing] = await db
    .select({ title: listingsTable.title })
    .from(listingsTable)
    .where(eq(listingsTable.id, proc.listingId))
    .limit(1);

  const [seller] = await db
    .select({ phone: usersTable.phone })
    .from(usersTable)
    .where(eq(usersTable.id, proc.sellerId))
    .limit(1);

  // In-app notification
  createNotification({
    userId: proc.sellerId,
    type: "message",
    title: "📄 Procuration à signer",
    body: `Votre procuration pour « ${listing?.title ?? "votre véhicule"} » est prête. Rendez-vous dans Espace perso → Documents pour la signer.`,
    url: "/account?tab=documents",
  });

  // SMS (graceful degrade if Twilio not configured)
  if (seller?.phone) {
    sendSms(
      seller.phone,
      `AutoMoto : votre procuration pour la vente de « ${listing?.title ?? "votre véhicule"} » est prête à signer. Connectez-vous sur AutoMoto → Mon espace → Documents.`
    ).catch(() => {/* ignore in dev */});
  }

  res.json(updated);
});

// ── POST /procurations/:id/sign  — seller signs the procuration ───────────────
router.post("/procurations/:id/sign", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const signedName = String(req.body?.signedName ?? "").trim();
  if (!signedName) {
    res.status(400).json({ error: "signedName is required" });
    return;
  }

  const [proc] = await db
    .select()
    .from(procurationsTable)
    .where(and(eq(procurationsTable.id, id), eq(procurationsTable.sellerId, user.id)))
    .limit(1);

  if (!proc) { res.status(404).json({ error: "Procuration not found" }); return; }
  if (proc.status === "pending") {
    res.status(409).json({ error: "La procuration n'a pas encore été envoyée par l'équipe AutoMoto." });
    return;
  }
  if (proc.status === "signed") {
    res.status(409).json({ error: "Déjà signée." });
    return;
  }

  const [updated] = await db
    .update(procurationsTable)
    .set({ status: "signed", signedAt: new Date(), signedName })
    .where(eq(procurationsTable.id, id))
    .returning();

  const [listing] = await db
    .select({ title: listingsTable.title })
    .from(listingsTable)
    .where(eq(listingsTable.id, proc.listingId))
    .limit(1);

  // Notify assigned admin (or any admin if adminId not set)
  const notifyAdminId = proc.adminId ?? await (async () => {
    const [admin] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.role, "admin"))
      .limit(1);
    return admin?.id ?? null;
  })();

  if (notifyAdminId) {
    createNotification({
      userId: notifyAdminId,
      type: "message",
      title: "✅ Procuration signée",
      body: `${signedName} a signé la procuration pour « ${listing?.title ?? "un véhicule"} ». L'annonce peut être activée.`,
      url: "/admin",
    });
  }

  res.json(updated);
});

export default router;
