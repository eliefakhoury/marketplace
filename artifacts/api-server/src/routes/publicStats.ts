import { Router, type IRouter } from "express";
import { eq, count } from "drizzle-orm";
import { db, listingsTable, usersTable, dealersTable } from "@workspace/db";

const router: IRouter = Router();

// GET /stats — public endpoint for homepage stats counters
router.get("/stats", async (_req, res): Promise<void> => {
  const [totalListings, totalUsers, totalDealers] = await Promise.all([
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "live")),
    db.select({ cnt: count() }).from(usersTable),
    db.select({ cnt: count() }).from(dealersTable).where(eq(dealersTable.status, "approved")),
  ]);

  res.json({
    totalListings: Number(totalListings[0].cnt),
    totalUsers: Number(totalUsers[0].cnt),
    totalDealers: Number(totalDealers[0].cnt),
  });
});

export default router;
