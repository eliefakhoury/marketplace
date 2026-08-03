import { Router, type IRouter } from "express";
import { eq, ilike, desc, count, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, listingsTable, usersTable, dealersTable, paymentsTable, listingFeesTable, reportsTable } from "@workspace/db";
import {
  AdminUpdateListingStatusBody,
  AdminUpdateUserBody,
  AdminUpdateDealerStatusBody,
} from "@workspace/api-zod";
import { requireAdmin, requireAuth, AuthenticatedRequest } from "../middlewares/auth";

const VALID_DURATIONS = [7, 15, 30, 60, 90] as const;

const router: IRouter = Router();

// GET /admin/listings
router.get("/admin/listings", requireAdmin, async (req, res): Promise<void> => {
  const status = (req.query.status as string) ?? "pending";
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;

  const statusFilter = status !== "all" ? eq(listingsTable.status, status as "pending" | "live" | "rejected") : undefined;

  const [listings, [{ cnt }]] = await Promise.all([
    db.select({ listing: listingsTable, seller: usersTable })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(statusFilter)
      .orderBy(desc(listingsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(statusFilter),
  ]);

  res.json({
    items: listings.map(r => ({
      ...r.listing,
      seller: r.seller ? { id: r.seller.id, phone: r.seller.phone, name: r.seller.name } : null,
    })),
    total: Number(cnt),
    page,
    limit,
  });
});

// PATCH /admin/listings/:id/status
router.patch("/admin/listings/:listingId/status", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = AdminUpdateListingStatusBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [updated] = await db.update(listingsTable)
    .set({
      status: parsed.data.status,
      rejectionReason: parsed.data.rejectionReason ?? null,
    })
    .where(eq(listingsTable.id, listingId))
    .returning();

  if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
  req.log.info({ listingId, status: parsed.data.status, adminId: (req as AuthenticatedRequest).user.id }, "Listing status updated");
  res.json(updated);
});

// GET /admin/users
router.get("/admin/users", requireAdmin, async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;
  const search = req.query.search as string | undefined;

  const where = search
    ? ilike(usersTable.phone, `%${search}%`)
    : undefined;

  const [users, [{ cnt }]] = await Promise.all([
    db.select().from(usersTable).where(where).orderBy(desc(usersTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(usersTable).where(where),
  ]);

  res.json({ items: users, total: Number(cnt), page, limit });
});

// PATCH /admin/users/:id
router.patch("/admin/users/:userId", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const userId = parseInt(raw, 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  const parsed = AdminUpdateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updates: Record<string, unknown> = {};
  if (parsed.data.role !== undefined) updates.role = parsed.data.role;
  if (parsed.data.isBanned !== undefined) updates.isBanned = parsed.data.isBanned;
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, userId)).returning();
  if (!updated) { res.status(404).json({ error: "User not found" }); return; }

  res.json(updated);
});

// GET /admin/dealers
router.get("/admin/dealers", requireAdmin, async (req, res): Promise<void> => {
  const status = (req.query.status as string) ?? "pending";
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;

  const statusFilter = status !== "all" ? eq(dealersTable.status, status as "pending" | "approved" | "rejected") : undefined;

  const [dealers, [{ cnt }]] = await Promise.all([
    db.select().from(dealersTable).where(statusFilter).orderBy(desc(dealersTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(dealersTable).where(statusFilter),
  ]);

  const items = await Promise.all(dealers.map(async d => {
    const [{ listingCount }] = await db.select({ listingCount: count() }).from(listingsTable).where(eq(listingsTable.dealerId, d.id));
    return { ...d, totalListings: Number(listingCount) };
  }));

  res.json({ items, total: Number(cnt), page, limit });
});

// PATCH /admin/dealers/:id/status
router.patch("/admin/dealers/:dealerId/status", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const parsed = AdminUpdateDealerStatusBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [updated] = await db.update(dealersTable)
    .set({ status: parsed.data.status })
    .where(eq(dealersTable.id, dealerId))
    .returning();

  if (!updated) { res.status(404).json({ error: "Dealer not found" }); return; }
  req.log.info({ dealerId, status: parsed.data.status, adminId: (req as AuthenticatedRequest).user.id }, "Dealer status updated");
  res.json({ ...updated, totalListings: 0 });
});

// GET /admin/stats
router.get("/admin/stats", requireAdmin, async (req, res): Promise<void> => {
  const [totalUsers, totalListings, pendingListings, liveListings, rejectedListings,
         totalDealers, pendingDealers, approvedDealers, revenueAll, revenueMonth, newUsers, byType] = await Promise.all([
    db.select({ cnt: count() }).from(usersTable),
    db.select({ cnt: count() }).from(listingsTable),
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "pending")),
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "live")),
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "rejected")),
    db.select({ cnt: count() }).from(dealersTable),
    db.select({ cnt: count() }).from(dealersTable).where(eq(dealersTable.status, "pending")),
    db.select({ cnt: count() }).from(dealersTable).where(eq(dealersTable.status, "approved")),
    db.select({ total: sum(paymentsTable.amount) }).from(paymentsTable).where(eq(paymentsTable.status, "completed")),
    db.select({ total: sum(paymentsTable.amount) }).from(paymentsTable).where(eq(paymentsTable.status, "completed")),
    db.select({ cnt: count() }).from(usersTable),
    db.select({ type: listingsTable.vehicleType, count: count() }).from(listingsTable).where(eq(listingsTable.status, "live")).groupBy(listingsTable.vehicleType),
  ]);

  res.json({
    totalUsers: Number(totalUsers[0].cnt),
    totalListings: Number(totalListings[0].cnt),
    pendingListings: Number(pendingListings[0].cnt),
    liveListings: Number(liveListings[0].cnt),
    rejectedListings: Number(rejectedListings[0].cnt),
    totalDealers: Number(totalDealers[0].cnt),
    pendingDealers: Number(pendingDealers[0].cnt),
    approvedDealers: Number(approvedDealers[0].cnt),
    totalRevenue: Number(revenueAll[0].total ?? 0),
    revenueThisMonth: Number(revenueMonth[0].total ?? 0),
    newUsersThisWeek: Number(newUsers[0].cnt),
    listingsByType: byType.map(r => ({ type: r.type, count: Number(r.count) })),
  });
});

// GET /admin/listing-fees — admin view (same data, behind auth)
router.get("/admin/listing-fees", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(fees);
});

// POST /admin/listing-fees/promo/start — save originals → set all fees to 0
router.post("/admin/listing-fees/promo/start", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  // Only save originals for rows that aren't already in a promo
  await Promise.all(fees.map(f =>
    db.update(listingFeesTable)
      .set({
        standardPriceXof: f.standardPriceXof ?? f.priceXof, // keep existing backup if already set
        priceXof: 0,
      })
      .where(eq(listingFeesTable.durationDays, f.durationDays))
  ));
  const updated = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(updated);
});

// POST /admin/listing-fees/promo/end — restore original prices
router.post("/admin/listing-fees/promo/end", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  await Promise.all(fees.map(f =>
    db.update(listingFeesTable)
      .set({
        priceXof: f.standardPriceXof ?? f.priceXof,
        standardPriceXof: null,
      })
      .where(eq(listingFeesTable.durationDays, f.durationDays))
  ));
  const updated = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(updated);
});

// PUT /admin/listing-fees
router.put("/admin/listing-fees", requireAdmin, async (req, res): Promise<void> => {
  const fees = req.body?.fees;
  if (!Array.isArray(fees)) { res.status(400).json({ error: "fees must be an array" }); return; }

  for (const fee of fees) {
    const days = Number(fee.durationDays);
    const price = Number(fee.priceXof);
    if (!VALID_DURATIONS.includes(days as any) || isNaN(price) || price < 0) {
      res.status(400).json({ error: `Invalid fee entry: ${JSON.stringify(fee)}` }); return;
    }
    await db.update(listingFeesTable)
      .set({ priceXof: price })
      .where(eq(listingFeesTable.durationDays, days));
  }

  const updated = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(updated);
});

// GET /admin/reports
router.get("/admin/reports", requireAdmin, async (req, res): Promise<void> => {
  const status = String(req.query.status ?? "pending");
  const page  = Math.max(1, parseInt(String(req.query.page  ?? "1"),  10));
  const limit = Math.min(100, parseInt(String(req.query.limit ?? "30"), 10));
  const offset = (page - 1) * limit;

  const reporter = alias(usersTable, "reporter");
  const reported = alias(usersTable, "reported");

  const where = status !== "all" ? eq(reportsTable.status, status) : undefined;

  const [rows, [{ cnt }]] = await Promise.all([
    db.select({
      id:             reportsTable.id,
      reason:         reportsTable.reason,
      status:         reportsTable.status,
      conversationId: reportsTable.conversationId,
      createdAt:      reportsTable.createdAt,
      reporterId:     reportsTable.reporterId,
      reportedId:     reportsTable.reportedId,
      reporterName:   reporter.name,
      reporterPhone:  reporter.phone,
      reportedName:   reported.name,
      reportedPhone:  reported.phone,
      reportedBanned: reported.isBanned,
    })
    .from(reportsTable)
    .leftJoin(reporter, eq(reportsTable.reporterId, reporter.id))
    .leftJoin(reported, eq(reportsTable.reportedId, reported.id))
    .where(where)
    .orderBy(desc(reportsTable.createdAt))
    .limit(limit).offset(offset),
    db.select({ cnt: count() }).from(reportsTable).where(where),
  ]);

  res.json({ items: rows, total: Number(cnt), page, limit });
});

// PATCH /admin/reports/:id/status
router.patch("/admin/reports/:id/status", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const status = String(req.body?.status ?? "");
  if (!["pending", "reviewed", "dismissed"].includes(status)) {
    res.status(400).json({ error: "status must be pending | reviewed | dismissed" }); return;
  }
  const [updated] = await db.update(reportsTable).set({ status }).where(eq(reportsTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Report not found" }); return; }
  res.json(updated);
});

export default router;
