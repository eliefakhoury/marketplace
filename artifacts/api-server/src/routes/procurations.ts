import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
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

// ── shared join helper (no N+1) ───────────────────────────────────────────────
/**
 * Returns all procurations matching a WHERE clause, already joined with
 * listing title and seller name — one query instead of N+2.
 */
async function queryProcurations(where?: Parameters<typeof db.select>[0]) {
  // Using subqueries via aliased joins to fetch listing + seller in one shot
  const rows = await db
    .select({
      id:          procurationsTable.id,
      listingId:   procurationsTable.listingId,
      sellerId:    procurationsTable.sellerId,
      adminId:     procurationsTable.adminId,
      status:      procurationsTable.status,
      sentAt:      procurationsTable.sentAt,
      signedAt:    procurationsTable.signedAt,
      signedName:  procurationsTable.signedName,
      createdAt:   procurationsTable.createdAt,
      // listing fields
      listingTitle: listingsTable.title,
      // seller fields
      sellerName:   usersTable.name,
      sellerPhone:  usersTable.phone,
    })
    .from(procurationsTable)
    .leftJoin(listingsTable, eq(listingsTable.id, procurationsTable.listingId))
    .leftJoin(usersTable, eq(usersTable.id, procurationsTable.sellerId))
    .orderBy(desc(procurationsTable.createdAt));

  return rows.map(r => ({
    id:         r.id,
    listingId:  r.listingId,
    sellerId:   r.sellerId,
    adminId:    r.adminId,
    status:     r.status,
    sentAt:     r.sentAt,
    signedAt:   r.signedAt,
    signedName: r.signedName,
    createdAt:  r.createdAt,
    listing:    r.listingTitle ? { id: r.listingId, title: r.listingTitle } : null,
    seller:     r.sellerName   ? { id: r.sellerId, name: r.sellerName, phone: r.sellerPhone } : null,
  }));
}

// ── GET /procurations  — admin: all procurations ──────────────────────────────
router.get("/procurations", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const rows = await queryProcurations();
  res.json(rows);
});

// ── GET /procurations/my  — seller: own procurations ─────────────────────────
router.get("/procurations/my", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  const rows = await db
    .select({
      id:          procurationsTable.id,
      listingId:   procurationsTable.listingId,
      sellerId:    procurationsTable.sellerId,
      adminId:     procurationsTable.adminId,
      status:      procurationsTable.status,
      sentAt:      procurationsTable.sentAt,
      signedAt:    procurationsTable.signedAt,
      signedName:  procurationsTable.signedName,
      createdAt:   procurationsTable.createdAt,
      listingTitle: listingsTable.title,
    })
    .from(procurationsTable)
    .leftJoin(listingsTable, eq(listingsTable.id, procurationsTable.listingId))
    .where(eq(procurationsTable.sellerId, user.id))
    .orderBy(desc(procurationsTable.createdAt));

  const enriched = rows.map(r => ({
    id: r.id, listingId: r.listingId, sellerId: r.sellerId, adminId: r.adminId,
    status: r.status, sentAt: r.sentAt, signedAt: r.signedAt, signedName: r.signedName,
    createdAt: r.createdAt,
    listing: r.listingTitle ? { id: r.listingId, title: r.listingTitle } : null,
  }));

  res.json(enriched);
});

// ── POST /procurations/:id/send  — admin sends procuration to seller ──────────
router.post("/procurations/:id/send", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin only" });
    return;
  }

  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  // Single join query — no N+1
  const [row] = await db
    .select({
      id:        procurationsTable.id,
      sellerId:  procurationsTable.sellerId,
      listingId: procurationsTable.listingId,
      status:    procurationsTable.status,
      listingTitle: listingsTable.title,
      sellerPhone:  usersTable.phone,
    })
    .from(procurationsTable)
    .leftJoin(listingsTable, eq(listingsTable.id, procurationsTable.listingId))
    .leftJoin(usersTable, eq(usersTable.id, procurationsTable.sellerId))
    .where(eq(procurationsTable.id, id))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Procuration not found" }); return; }
  if (row.status === "signed") {
    res.status(409).json({ error: "Already signed — cannot re-send" });
    return;
  }

  const [updated] = await db
    .update(procurationsTable)
    .set({ status: "sent", sentAt: new Date(), adminId: user.id })
    .where(eq(procurationsTable.id, id))
    .returning();

  createNotification({
    userId: row.sellerId,
    type: "message",
    title: "📄 Procuration à signer",
    body: `Votre procuration pour « ${row.listingTitle ?? "votre véhicule"} » est prête. Rendez-vous dans Espace perso → Documents pour la signer.`,
    url: "/account?tab=documents",
  });

  if (row.sellerPhone) {
    sendSms(
      row.sellerPhone,
      `AutoMoto : votre procuration pour la vente de « ${row.listingTitle ?? "votre véhicule"} » est prête à signer. Connectez-vous sur AutoMoto → Mon espace → Documents.`
    ).catch(() => {/* graceful degrade */});
  }

  res.json(updated);
});

// ── POST /procurations/:id/sign  — seller signs the procuration ───────────────
router.post("/procurations/:id/sign", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const signedName = String(req.body?.signedName ?? "").trim();
  if (!signedName) {
    res.status(400).json({ error: "signedName is required" });
    return;
  }

  // Verify ownership and get listing title in one query
  const [row] = await db
    .select({
      id:        procurationsTable.id,
      sellerId:  procurationsTable.sellerId,
      listingId: procurationsTable.listingId,
      adminId:   procurationsTable.adminId,
      status:    procurationsTable.status,
      listingTitle: listingsTable.title,
    })
    .from(procurationsTable)
    .leftJoin(listingsTable, eq(listingsTable.id, procurationsTable.listingId))
    .where(eq(procurationsTable.id, id))
    .limit(1);

  if (!row || row.sellerId !== user.id) {
    res.status(404).json({ error: "Procuration not found" });
    return;
  }
  if (row.status === "pending") {
    res.status(409).json({ error: "La procuration n'a pas encore été envoyée par l'équipe AutoMoto." });
    return;
  }
  if (row.status === "signed") {
    res.status(409).json({ error: "Déjà signée." });
    return;
  }

  const [updated] = await db
    .update(procurationsTable)
    .set({ status: "signed", signedAt: new Date(), signedName })
    .where(eq(procurationsTable.id, id))
    .returning();

  // Notify assigned admin (or first admin found)
  const notifyAdminId = row.adminId ?? await (async () => {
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
      body: `${signedName} a signé la procuration pour « ${row.listingTitle ?? "un véhicule"} ». L'annonce peut être activée.`,
      url: "/admin",
    });
  }

  res.json(updated);
});

export default router;
