import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, searchAlertsTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

const router: IRouter = Router();

// GET /search-alerts — list the current user's saved search alerts
router.get("/search-alerts", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const alerts = await db
    .select()
    .from(searchAlertsTable)
    .where(eq(searchAlertsTable.userId, user.id))
    .orderBy(desc(searchAlertsTable.createdAt));
  res.json(alerts);
});

// POST /search-alerts — create a new saved search alert
router.post("/search-alerts", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const {
    label, vehicleType, make, model, condition, fuelType,
    minPrice, maxPrice, minYear, maxYear, location, maxMileage, q,
  } = req.body as Record<string, any>;

  if (!label?.trim()) { res.status(400).json({ error: "label is required" }); return; }

  const [created] = await db
    .insert(searchAlertsTable)
    .values({
      userId: user.id,
      label: String(label).trim(),
      vehicleType: vehicleType ?? null,
      make: make ?? null,
      model: model ?? null,
      condition: condition ?? null,
      fuelType: fuelType ?? null,
      minPrice: minPrice != null ? Number(minPrice) : null,
      maxPrice: maxPrice != null ? Number(maxPrice) : null,
      minYear: minYear != null ? Number(minYear) : null,
      maxYear: maxYear != null ? Number(maxYear) : null,
      location: location ?? null,
      maxMileage: maxMileage != null ? Number(maxMileage) : null,
      q: q ?? null,
    })
    .returning();

  res.status(201).json(created);
});

// PATCH /search-alerts/:id — update an existing saved search alert
router.patch("/search-alerts/:id", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const alertId = parseInt(String(req.params.id), 10);
  if (isNaN(alertId)) { res.status(400).json({ error: "Invalid alert id" }); return; }

  const {
    label, vehicleType, make, model, condition, fuelType,
    minPrice, maxPrice, minYear, maxYear, location, maxMileage, q,
  } = req.body as Record<string, any>;

  const [existing] = await db.select().from(searchAlertsTable).where(eq(searchAlertsTable.id, alertId)).limit(1);
  if (!existing || existing.userId !== user.id) { res.status(404).json({ error: "Alert not found" }); return; }

  const [updated] = await db
    .update(searchAlertsTable)
    .set({
      ...(label != null ? { label: String(label).trim() } : {}),
      vehicleType: vehicleType ?? existing.vehicleType,
      make: make !== undefined ? (make ?? null) : existing.make,
      model: model !== undefined ? (model ?? null) : existing.model,
      condition: condition !== undefined ? (condition ?? null) : existing.condition,
      fuelType: fuelType !== undefined ? (fuelType ?? null) : existing.fuelType,
      minPrice: minPrice !== undefined ? (minPrice != null ? Number(minPrice) : null) : existing.minPrice,
      maxPrice: maxPrice !== undefined ? (maxPrice != null ? Number(maxPrice) : null) : existing.maxPrice,
      minYear: minYear !== undefined ? (minYear != null ? Number(minYear) : null) : existing.minYear,
      maxYear: maxYear !== undefined ? (maxYear != null ? Number(maxYear) : null) : existing.maxYear,
      location: location !== undefined ? (location ?? null) : existing.location,
      maxMileage: maxMileage !== undefined ? (maxMileage != null ? Number(maxMileage) : null) : existing.maxMileage,
      q: q !== undefined ? (q ?? null) : existing.q,
    })
    .where(eq(searchAlertsTable.id, alertId))
    .returning();

  res.json(updated);
});

// DELETE /search-alerts/:id — delete a saved search alert
router.delete("/search-alerts/:id", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const alertId = parseInt(String(req.params.id), 10);
  if (isNaN(alertId)) { res.status(400).json({ error: "Invalid alert id" }); return; }

  const [deleted] = await db
    .delete(searchAlertsTable)
    .where(eq(searchAlertsTable.id, alertId))
    .returning();

  if (!deleted || deleted.userId !== user.id) {
    res.status(404).json({ error: "Alert not found" });
    return;
  }
  res.json({ ok: true });
});

export default router;
