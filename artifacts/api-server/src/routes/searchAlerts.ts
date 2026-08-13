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

// DELETE /search-alerts/:id — delete a saved search alert
router.delete("/search-alerts/:id", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const alertId = parseInt(req.params.id, 10);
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
