/**
 * @module routes/wantedAds
 *
 * Buyer "Je cherche" wanted-ad endpoints.
 *
 * POST   /wanted-ads            — create a wanted ad (auth required)
 * GET    /wanted-ads            — list all active wanted ads (public, paginated)
 * GET    /wanted-ads/mine       — list own wanted ads (auth required)
 * DELETE /wanted-ads/:id        — delete own wanted ad (auth required)
 */
import { Router, type IRouter } from "express";
import { eq, and, desc, gte } from "drizzle-orm";
import { db, carWantedAdsTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";

const router: IRouter = Router();

// ── POST /wanted-ads — create a wanted ad ────────────────────────────────────
router.post("/wanted-ads", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const {
    make, model, yearMin, yearMax, priceMax, mileageMax,
    fuelType, transmission, bodyType, description, location,
  } = req.body as Record<string, any>;

  if (!description?.trim() && !make?.trim()) {
    res.status(400).json({ error: "Au moins une marque ou une description est requise" });
    return;
  }

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);

  const [created] = await db
    .insert(carWantedAdsTable)
    .values({
      userId:       user.id,
      make:         make?.trim() || null,
      model:        model?.trim() || null,
      yearMin:      yearMin != null ? Number(yearMin) : null,
      yearMax:      yearMax != null ? Number(yearMax) : null,
      priceMax:     priceMax != null ? Number(priceMax) : null,
      mileageMax:   mileageMax != null ? Number(mileageMax) : null,
      fuelType:     fuelType || null,
      transmission: transmission || null,
      bodyType:     bodyType || null,
      description:  description?.trim() || null,
      location:     location?.trim() || null,
      isActive:     true,
      expiresAt,
    })
    .returning();

  res.status(201).json(created);
});

// ── GET /wanted-ads — list all active wanted ads (public) ─────────────────────
router.get("/wanted-ads", async (req, res): Promise<void> => {
  const page  = Math.max(1, Number(req.query['page']  ?? 1));
  const limit = Math.min(50, Math.max(1, Number(req.query['limit'] ?? 20)));
  const offset = (page - 1) * limit;
  const now = new Date();

  const rows = await db
    .select({
      id:           carWantedAdsTable.id,
      userId:       carWantedAdsTable.userId,
      make:         carWantedAdsTable.make,
      model:        carWantedAdsTable.model,
      yearMin:      carWantedAdsTable.yearMin,
      yearMax:      carWantedAdsTable.yearMax,
      priceMax:     carWantedAdsTable.priceMax,
      mileageMax:   carWantedAdsTable.mileageMax,
      fuelType:     carWantedAdsTable.fuelType,
      transmission: carWantedAdsTable.transmission,
      bodyType:     carWantedAdsTable.bodyType,
      description:  carWantedAdsTable.description,
      location:     carWantedAdsTable.location,
      createdAt:    carWantedAdsTable.createdAt,
      expiresAt:    carWantedAdsTable.expiresAt,
    })
    .from(carWantedAdsTable)
    .where(
      and(
        eq(carWantedAdsTable.isActive, true),
        gte(carWantedAdsTable.expiresAt, now),
      )
    )
    .orderBy(desc(carWantedAdsTable.createdAt))
    .limit(limit)
    .offset(offset);

  res.json({ items: rows, page, limit });
});

// ── GET /wanted-ads/mine — list own wanted ads ────────────────────────────────
router.get("/wanted-ads/mine", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  const rows = await db
    .select()
    .from(carWantedAdsTable)
    .where(eq(carWantedAdsTable.userId, user.id))
    .orderBy(desc(carWantedAdsTable.createdAt));

  res.json(rows);
});

// ── DELETE /wanted-ads/:id — delete own wanted ad ────────────────────────────
router.delete("/wanted-ads/:id", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const adId = parseInt(req.params['id'] as string, 10);

  if (isNaN(adId)) {
    res.status(400).json({ error: "ID invalide" });
    return;
  }

  const [existing] = await db
    .select({ id: carWantedAdsTable.id, userId: carWantedAdsTable.userId })
    .from(carWantedAdsTable)
    .where(eq(carWantedAdsTable.id, adId))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Annonce introuvable" });
    return;
  }

  if (existing.userId !== user.id) {
    res.status(403).json({ error: "Non autorisé" });
    return;
  }

  await db.delete(carWantedAdsTable).where(eq(carWantedAdsTable.id, adId));
  res.json({ success: true });
});

export default router;
