/**
 * @module routes/auctions
 *
 * Full auction system API endpoints.
 *
 * Routes (specific before wildcard):
 *   GET    /auctions              — browse live/scheduled auctions (public)
 *   GET    /auctions/my           — seller's own auctions (auth)
 *   GET    /admin/auctions        — all auctions (admin)
 *   PATCH  /admin/auctions/:id    — admin status override (admin)
 *   GET    /auctions/:id          — single auction detail (public)
 *   POST   /auctions              — create auction (auth)
 *   PATCH  /auctions/:id          — update auction draft (auth, seller)
 *   DELETE /auctions/:id          — cancel auction (auth, seller/admin)
 *   POST   /auctions/:id/bid      — place a bid (auth)
 *   POST   /auctions/:id/watch    — toggle watch (auth)
 */
import { Router, type Request, type Response } from "express";
import { eq, and, sql, desc, count, inArray, isNull } from "drizzle-orm";
import {
  db,
  auctionsTable,
  auctionBidsTable,
  auctionWatchersTable,
  listingsTable,
  usersTable,
  dealersTable,
} from "@workspace/db";
import { requireAuth, requireAdmin, type AuthenticatedRequest } from "../middlewares/auth";
import { hasDealerSection } from "./dealers";
import { logger } from "../lib/logger";
import { createNotification } from "../lib/notifications";
import { sendPushToUser } from "../lib/pushNotifications";
import { parseNotifPrefs } from "../lib/notificationPrefs";

const router = Router();

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseId(s: string | string[] | undefined): number | null {
  const str = Array.isArray(s) ? s[0] : s;
  if (!str) return null;
  const n = Number(str);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getBidCount(auctionId: number): Promise<number> {
  const [row] = await db
    .select({ cnt: count() })
    .from(auctionBidsTable)
    .where(eq(auctionBidsTable.auctionId, auctionId));
  return Number(row?.cnt ?? 0);
}

async function isWatchingAuction(auctionId: number, userId: number | undefined): Promise<boolean> {
  if (!userId) return false;
  const [row] = await db
    .select({ auctionId: auctionWatchersTable.auctionId })
    .from(auctionWatchersTable)
    .where(
      and(
        eq(auctionWatchersTable.auctionId, auctionId),
        eq(auctionWatchersTable.userId, userId),
      ),
    )
    .limit(1);
  return !!row;
}

// ── GET /auctions ─────────────────────────────────────────────────────────────
router.get("/auctions", async (req: Request, res: Response): Promise<void> => {
  const authUser = (req as AuthenticatedRequest).user;
  const rawStatus = (req.query["status"] as string) ?? "live,scheduled";
  const statusList = rawStatus.split(",").map((s) => s.trim()).filter(Boolean);
  const page = Math.max(1, Number(req.query["page"] ?? 1));
  const limit = Math.min(50, Math.max(1, Number(req.query["limit"] ?? 20)));
  const offset = (page - 1) * limit;

  const rows = await db
    .select({
      id: auctionsTable.id,
      listingId: auctionsTable.listingId,
      startingBid: auctionsTable.startingBid,
      currentBid: auctionsTable.currentBid,
      incrementMin: auctionsTable.incrementMin,
      reservePrice: auctionsTable.reservePrice,
      startsAt: auctionsTable.startsAt,
      endsAt: auctionsTable.endsAt,
      status: auctionsTable.status,
      sellerId: auctionsTable.sellerId,
      listingTitle: listingsTable.title,
      listingMake: listingsTable.make,
      listingModel: listingsTable.model,
      listingYear: listingsTable.year,
      listingImages: listingsTable.images,
      sellerName: usersTable.name,
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .innerJoin(usersTable, eq(auctionsTable.sellerId, usersTable.id))
    .where(
      sql`${auctionsTable.status}::text = ANY(ARRAY[${sql.join(
        statusList.map((s) => sql`${s}`),
        sql`, `,
      )}])`,
    )
    .orderBy(auctionsTable.endsAt)
    .limit(limit)
    .offset(offset);

  const [{ total }] = await db
    .select({ total: count() })
    .from(auctionsTable)
    .where(
      sql`${auctionsTable.status}::text = ANY(ARRAY[${sql.join(
        statusList.map((s) => sql`${s}`),
        sql`, `,
      )}])`,
    );

  const auctionIds = rows.map((r) => r.id);
  const bidCounts: Record<number, number> = {};
  const watchingSet = new Set<number>();

  if (auctionIds.length > 0) {
    const bidCountRows = await db
      .select({ auctionId: auctionBidsTable.auctionId, cnt: count() })
      .from(auctionBidsTable)
      .where(inArray(auctionBidsTable.auctionId, auctionIds))
      .groupBy(auctionBidsTable.auctionId);
    for (const r of bidCountRows) {
      bidCounts[r.auctionId] = Number(r.cnt);
    }

    if (authUser?.id) {
      const watchRows = await db
        .select({ auctionId: auctionWatchersTable.auctionId })
        .from(auctionWatchersTable)
        .where(
          and(
            inArray(auctionWatchersTable.auctionId, auctionIds),
            eq(auctionWatchersTable.userId, authUser.id),
          ),
        );
      for (const r of watchRows) {
        watchingSet.add(r.auctionId);
      }
    }
  }

  const items = rows.map((r) => ({
    id: r.id,
    listingId: r.listingId,
    listing: {
      title: r.listingTitle,
      make: r.listingMake,
      model: r.listingModel,
      year: r.listingYear,
      images: r.listingImages,
    },
    startingBid: r.startingBid,
    currentBid: r.currentBid,
    incrementMin: r.incrementMin,
    isReserveSet: r.reservePrice !== null,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    status: r.status,
    bidCount: bidCounts[r.id] ?? 0,
    isWatching: watchingSet.has(r.id),
  }));

  res.json({ items, total: Number(total), page, limit });
});

// ── GET /auctions/my ─────────────────────────────────────────────────────────
router.get("/auctions/my", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  const rows = await db
    .select({
      id: auctionsTable.id,
      listingId: auctionsTable.listingId,
      sellerId: auctionsTable.sellerId,
      startingBid: auctionsTable.startingBid,
      reservePrice: auctionsTable.reservePrice,
      currentBid: auctionsTable.currentBid,
      currentBidderId: auctionsTable.currentBidderId,
      incrementMin: auctionsTable.incrementMin,
      startsAt: auctionsTable.startsAt,
      endsAt: auctionsTable.endsAt,
      status: auctionsTable.status,
      winnerId: auctionsTable.winnerId,
      extensionCount: auctionsTable.extensionCount,
      createdAt: auctionsTable.createdAt,
      updatedAt: auctionsTable.updatedAt,
      listingTitle: listingsTable.title,
      listingMake: listingsTable.make,
      listingModel: listingsTable.model,
      listingYear: listingsTable.year,
      listingImages: listingsTable.images,
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .where(eq(auctionsTable.sellerId, user.id))
    .orderBy(desc(auctionsTable.createdAt));

  const auctionIds = rows.map((r) => r.id);
  const bidCounts: Record<number, number> = {};
  if (auctionIds.length > 0) {
    const bidCountRows = await db
      .select({ auctionId: auctionBidsTable.auctionId, cnt: count() })
      .from(auctionBidsTable)
      .where(inArray(auctionBidsTable.auctionId, auctionIds))
      .groupBy(auctionBidsTable.auctionId);
    for (const r of bidCountRows) {
      bidCounts[r.auctionId] = Number(r.cnt);
    }
  }

  const items = rows.map((r) => ({
    id: r.id,
    listingId: r.listingId,
    sellerId: r.sellerId,
    startingBid: r.startingBid,
    reservePrice: r.reservePrice,
    currentBid: r.currentBid,
    currentBidderId: r.currentBidderId,
    incrementMin: r.incrementMin,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    status: r.status,
    winnerId: r.winnerId,
    extensionCount: r.extensionCount,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    listing: {
      title: r.listingTitle,
      make: r.listingMake,
      model: r.listingModel,
      year: r.listingYear,
      images: r.listingImages,
    },
    bidCount: bidCounts[r.id] ?? 0,
  }));

  res.json({ items });
});

// ── GET /admin/auctions ───────────────────────────────────────────────────────
router.get("/admin/auctions", requireAdmin, async (_req: Request, res: Response): Promise<void> => {
  const rows = await db
    .select({
      id: auctionsTable.id,
      listingId: auctionsTable.listingId,
      sellerId: auctionsTable.sellerId,
      startingBid: auctionsTable.startingBid,
      reservePrice: auctionsTable.reservePrice,
      currentBid: auctionsTable.currentBid,
      incrementMin: auctionsTable.incrementMin,
      startsAt: auctionsTable.startsAt,
      endsAt: auctionsTable.endsAt,
      status: auctionsTable.status,
      winnerId: auctionsTable.winnerId,
      createdAt: auctionsTable.createdAt,
      listingTitle: listingsTable.title,
      sellerName: usersTable.name,
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .innerJoin(usersTable, eq(auctionsTable.sellerId, usersTable.id))
    .orderBy(desc(auctionsTable.createdAt));

  const auctionIds = rows.map((r) => r.id);
  const bidCounts: Record<number, number> = {};
  if (auctionIds.length > 0) {
    const bidCountRows = await db
      .select({ auctionId: auctionBidsTable.auctionId, cnt: count() })
      .from(auctionBidsTable)
      .where(inArray(auctionBidsTable.auctionId, auctionIds))
      .groupBy(auctionBidsTable.auctionId);
    for (const r of bidCountRows) {
      bidCounts[r.auctionId] = Number(r.cnt);
    }
  }

  const items = rows.map((r) => ({
    ...r,
    bidCount: bidCounts[r.id] ?? 0,
  }));

  res.json({ items });
});

// ── PATCH /admin/auctions/:id ─────────────────────────────────────────────────
router.patch("/admin/auctions/:id", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  const id = parseId(req.params["id"]);
  if (!id) { res.status(400).json({ error: "ID invalide" }); return; }

  const { status } = req.body ?? {};
  const allowed = ["cancelled", "live", "ended"];
  if (!status || !allowed.includes(status)) {
    res.status(400).json({ error: `status doit être parmi : ${allowed.join(", ")}` });
    return;
  }

  const [auction] = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(eq(auctionsTable.id, id))
    .limit(1);
  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }

  const [updated] = await db
    .update(auctionsTable)
    .set({ status: status as "cancelled" | "live" | "ended", updatedAt: new Date() })
    .where(eq(auctionsTable.id, id))
    .returning();

  res.json(updated);
});

// ── GET /auctions/:id ─────────────────────────────────────────────────────────
router.get("/auctions/:id", async (req: Request, res: Response): Promise<void> => {
  const authUser = (req as AuthenticatedRequest).user;
  const id = parseId(req.params["id"]);
  if (!id) { res.status(400).json({ error: "ID invalide" }); return; }

  const [row] = await db
    .select({
      id: auctionsTable.id,
      listingId: auctionsTable.listingId,
      sellerId: auctionsTable.sellerId,
      startingBid: auctionsTable.startingBid,
      reservePrice: auctionsTable.reservePrice,
      currentBid: auctionsTable.currentBid,
      currentBidderId: auctionsTable.currentBidderId,
      incrementMin: auctionsTable.incrementMin,
      startsAt: auctionsTable.startsAt,
      endsAt: auctionsTable.endsAt,
      status: auctionsTable.status,
      winnerId: auctionsTable.winnerId,
      winnerNotifiedAt: auctionsTable.winnerNotifiedAt,
      extensionCount: auctionsTable.extensionCount,
      createdAt: auctionsTable.createdAt,
      updatedAt: auctionsTable.updatedAt,
      listingTitle: listingsTable.title,
      listingMake: listingsTable.make,
      listingModel: listingsTable.model,
      listingYear: listingsTable.year,
      listingMileage: listingsTable.mileage,
      listingFuelType: listingsTable.fuelType,
      listingLocation: listingsTable.location,
      listingImages: listingsTable.images,
      listingCondition: listingsTable.condition,
      listingUserId: listingsTable.userId,
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .where(eq(auctionsTable.id, id))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Enchère introuvable" }); return; }

  // Bid history: last 20 bids ordered by amount DESC
  const bids = await db
    .select({
      id: auctionBidsTable.id,
      amount: auctionBidsTable.amount,
      userId: auctionBidsTable.userId,
      createdAt: auctionBidsTable.createdAt,
    })
    .from(auctionBidsTable)
    .where(eq(auctionBidsTable.auctionId, id))
    .orderBy(desc(auctionBidsTable.amount))
    .limit(20);

  // Mask bidders — label by rank
  const bidHistory = bids.map((b, idx) => ({
    amount: b.amount,
    bidderLabel: `Enchérisseur #${idx + 1}`,
    createdAt: b.createdAt,
    isYours: authUser?.id === b.userId,
  }));

  const totalBidCount = await getBidCount(id);

  // User's highest bid
  let userHighestBid: number | null = null;
  if (authUser?.id) {
    const [userBid] = await db
      .select({ amount: auctionBidsTable.amount })
      .from(auctionBidsTable)
      .where(
        and(
          eq(auctionBidsTable.auctionId, id),
          eq(auctionBidsTable.userId, authUser.id),
        ),
      )
      .orderBy(desc(auctionBidsTable.amount))
      .limit(1);
    userHighestBid = userBid?.amount ?? null;
  }

  const watching = await isWatchingAuction(id, authUser?.id);
  const isSeller = authUser?.id === row.sellerId;

  res.json({
    id: row.id,
    listingId: row.listingId,
    sellerId: row.sellerId,
    startingBid: row.startingBid,
    ...(isSeller ? { reservePrice: row.reservePrice } : { isReserveSet: row.reservePrice !== null }),
    currentBid: row.currentBid,
    currentBidderId: row.currentBidderId,
    incrementMin: row.incrementMin,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status,
    winnerId: row.winnerId,
    winnerNotifiedAt: row.winnerNotifiedAt,
    extensionCount: row.extensionCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    listing: {
      title: row.listingTitle,
      make: row.listingMake,
      model: row.listingModel,
      year: row.listingYear,
      mileage: row.listingMileage,
      fuelType: row.listingFuelType,
      location: row.listingLocation,
      images: row.listingImages,
      condition: row.listingCondition,
    },
    bidHistory,
    bidCount: totalBidCount,
    isWatching: watching,
    userHighestBid,
    timeLeftMs: row.endsAt.getTime() - Date.now(),
  });
});

// ── POST /auctions ────────────────────────────────────────────────────────────
router.post("/auctions", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const { listingId, startingBid, reservePrice, startsAt, endsAt } = req.body ?? {};

  if (!listingId || startingBid == null || !startsAt || !endsAt) {
    res.status(400).json({ error: "listingId, startingBid, startsAt et endsAt sont requis" });
    return;
  }

  const startingBidNum = Number(startingBid);
  if (isNaN(startingBidNum) || startingBidNum < 100000) {
    res.status(400).json({ error: "startingBid doit être >= 100 000 FCFA" });
    return;
  }

  const startsAtDate = new Date(startsAt);
  if (isNaN(startsAtDate.getTime())) {
    res.status(400).json({ error: "startsAt est invalide" });
    return;
  }

  const endsAtDate = new Date(endsAt);
  if (isNaN(endsAtDate.getTime())) {
    res.status(400).json({ error: "endsAt est invalide" });
    return;
  }

  if (endsAtDate <= startsAtDate) {
    res.status(400).json({ error: "endsAt doit être après startsAt" });
    return;
  }

  const maxEnd = new Date(startsAtDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (endsAtDate > maxEnd) {
    res.status(400).json({ error: "La durée de l'enchère ne peut pas dépasser 7 jours" });
    return;
  }

  const [listing] = await db
    .select({ id: listingsTable.id, userId: listingsTable.userId, status: listingsTable.status, dealerId: listingsTable.dealerId })
    .from(listingsTable)
    .where(eq(listingsTable.id, Number(listingId)))
    .limit(1);

  // Personal listing: only the owner. Dealership listing: any member with the
  // 'annonces' permission (or admin) can auction it from the pro space.
  let allowed = !!listing && listing.userId === user.id;
  if (listing && !allowed && listing.dealerId != null) {
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, listing.dealerId)).limit(1);
    if (dealer && (user.role === "admin" || (await hasDealerSection(user.id, dealer, ["annonces"])))) {
      allowed = true;
    }
  }

  if (!listing || !allowed) {
    res.status(404).json({ error: "Annonce introuvable ou ne vous appartient pas" });
    return;
  }
  if (listing.status !== "live") {
    res.status(400).json({ error: "Seules les annonces actives peuvent être mises aux enchères" });
    return;
  }

  const [existing] = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(
      and(
        eq(auctionsTable.listingId, Number(listingId)),
        sql`${auctionsTable.status}::text IN ('live','scheduled','draft')`,
      ),
    )
    .limit(1);

  if (existing) {
    res.status(409).json({ error: "Une enchère est déjà active ou planifiée pour cette annonce" });
    return;
  }

  const now = new Date();
  const oneMinuteFromNow = new Date(now.getTime() + 60 * 1000);
  const status: "live" | "scheduled" = startsAtDate <= oneMinuteFromNow ? "live" : "scheduled";
  const effectiveStartsAt = status === "live" ? now : startsAtDate;

  const [auction] = await db
    .insert(auctionsTable)
    .values({
      listingId: Number(listingId),
      sellerId: user.id,
      startingBid: startingBidNum,
      reservePrice: reservePrice != null ? Number(reservePrice) : null,
      incrementMin: 50000,
      startsAt: effectiveStartsAt,
      endsAt: endsAtDate,
      status,
    })
    .returning();

  logger.info({ auctionId: auction.id, listingId, userId: user.id }, "Auction created");
  res.status(201).json(auction);
});

// ── PATCH /auctions/:id ───────────────────────────────────────────────────────
router.patch("/auctions/:id", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseId(req.params["id"]);
  if (!id) { res.status(400).json({ error: "ID invalide" }); return; }

  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, id))
    .limit(1);

  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }
  if (auction.sellerId !== user.id) { res.status(403).json({ error: "Accès refusé" }); return; }
  if (!["draft", "scheduled"].includes(auction.status)) {
    res.status(400).json({ error: "Seules les enchères en brouillon ou planifiées peuvent être modifiées" });
    return;
  }

  const bidCount = await getBidCount(id);
  if (bidCount > 0) {
    res.status(400).json({ error: "Impossible de modifier une enchère qui a déjà reçu des offres" });
    return;
  }

  const { startingBid, reservePrice, startsAt, endsAt } = req.body ?? {};

  const updates: {
    startingBid?: number;
    reservePrice?: number | null;
    startsAt?: Date;
    endsAt?: Date;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  if (startingBid !== undefined) {
    const v = Number(startingBid);
    if (isNaN(v) || v < 100000) { res.status(400).json({ error: "startingBid doit être >= 100 000 FCFA" }); return; }
    updates.startingBid = v;
  }
  if (reservePrice !== undefined) {
    updates.reservePrice = reservePrice === null ? null : Number(reservePrice);
  }
  if (startsAt !== undefined) {
    const d = new Date(startsAt);
    if (isNaN(d.getTime())) { res.status(400).json({ error: "startsAt invalide" }); return; }
    updates.startsAt = d;
  }
  if (endsAt !== undefined) {
    const d = new Date(endsAt);
    if (isNaN(d.getTime())) { res.status(400).json({ error: "endsAt invalide" }); return; }
    updates.endsAt = d;
  }

  const [updated] = await db
    .update(auctionsTable)
    .set(updates)
    .where(eq(auctionsTable.id, id))
    .returning();

  res.json(updated);
});

// ── DELETE /auctions/:id ──────────────────────────────────────────────────────
router.delete("/auctions/:id", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseId(req.params["id"]);
  if (!id) { res.status(400).json({ error: "ID invalide" }); return; }

  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, id))
    .limit(1);

  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }

  const isAdmin = user.role === "admin";
  const isSeller = auction.sellerId === user.id;
  if (!isAdmin && !isSeller) { res.status(403).json({ error: "Accès refusé" }); return; }

  if (auction.status === "live") {
    const bidCount = await getBidCount(id);
    if (bidCount > 0) {
      res.status(409).json({ error: "Impossible d'annuler une enchère avec des offres actives" });
      return;
    }
  }

  await db
    .update(auctionsTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(auctionsTable.id, id));

  res.json({ success: true });
});

// ── POST /auctions/:id/bid ────────────────────────────────────────────────────
router.post("/auctions/:id/bid", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseId(req.params["id"]);
  if (!id) { res.status(400).json({ error: "ID invalide" }); return; }

  const { amount, maxAutoBid } = req.body ?? {};
  const amountNum = Number(amount);
  if (!amount || isNaN(amountNum) || amountNum < 1) {
    res.status(400).json({ error: "Montant invalide" });
    return;
  }

  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, id))
    .limit(1);

  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }
  if (auction.status !== "live") {
    res.status(400).json({ error: "Cette enchère n'est pas ouverte aux offres" });
    return;
  }

  if (auction.sellerId === user.id) {
    res.status(403).json({ error: "Vous ne pouvez pas enchérir sur votre propre annonce" });
    return;
  }

  const minimumBid =
    auction.currentBid !== null
      ? auction.currentBid + auction.incrementMin
      : auction.startingBid;

  if (amountNum < minimumBid) {
    res.status(400).json({
      error: `L'offre minimale est de ${minimumBid.toLocaleString("fr-CI")} FCFA`,
      minimumBid,
    });
    return;
  }

  const prevBidderId = auction.currentBidderId;

  const now = new Date();
  let newEndsAt = auction.endsAt;
  let newExtensionCount = auction.extensionCount;

  const twoMinutesMs = 2 * 60 * 1000;
  if (newEndsAt.getTime() - now.getTime() < twoMinutesMs && newExtensionCount < 5) {
    newEndsAt = new Date(newEndsAt.getTime() + twoMinutesMs);
    newExtensionCount += 1;
  }

  // Conditional claim: only accept the bid if the auction is still live, not
  // past its deadline, and the price hasn't moved since we validated it. This
  // makes bidding mutually exclusive with scheduler closure and with
  // concurrent bids (stale minimum → 409, retry with fresh price).
  const [claimed] = await db
    .update(auctionsTable)
    .set({
      currentBid: amountNum,
      currentBidderId: user.id,
      endsAt: newEndsAt,
      extensionCount: newExtensionCount,
      updatedAt: now,
    })
    .where(and(
      eq(auctionsTable.id, id),
      eq(auctionsTable.status, "live"),
      sql`${auctionsTable.endsAt} > now()`,
      auction.currentBid !== null
        ? eq(auctionsTable.currentBid, auction.currentBid)
        : isNull(auctionsTable.currentBid),
    ))
    .returning({ id: auctionsTable.id });

  if (!claimed) {
    res.status(409).json({ error: "L'enchère vient d'évoluer ou est terminée — actualisez et réessayez" });
    return;
  }

  await db
    .insert(auctionBidsTable)
    .values({
      auctionId: id,
      userId: user.id,
      amount: amountNum,
      isAutoBid: false,
      maxAutoBid: maxAutoBid != null ? Number(maxAutoBid) : null,
    });

  // Auto-bid counter
  if (prevBidderId && prevBidderId !== user.id) {
    const [prevTopBid] = await db
      .select({ maxAutoBid: auctionBidsTable.maxAutoBid })
      .from(auctionBidsTable)
      .where(
        and(
          eq(auctionBidsTable.auctionId, id),
          eq(auctionBidsTable.userId, prevBidderId),
        ),
      )
      .orderBy(desc(auctionBidsTable.createdAt))
      .limit(1);

    if (prevTopBid?.maxAutoBid && prevTopBid.maxAutoBid > amountNum) {
      const counterAmount = Math.min(
        amountNum + auction.incrementMin,
        prevTopBid.maxAutoBid,
      );
      if (counterAmount > amountNum) {
        await db.insert(auctionBidsTable).values({
          auctionId: id,
          userId: prevBidderId,
          amount: counterAmount,
          isAutoBid: true,
          maxAutoBid: prevTopBid.maxAutoBid,
        });
        await db
          .update(auctionsTable)
          .set({
            currentBid: counterAmount,
            currentBidderId: prevBidderId,
            updatedAt: new Date(),
          })
          .where(and(eq(auctionsTable.id, id), eq(auctionsTable.status, "live")));
      }
    }
  }

  // Notify previous highest bidder (outbid) — fire and forget
  if (prevBidderId && prevBidderId !== user.id) {
    Promise.resolve().then(async () => {
      try {
        const [prevUser] = await db
          .select({ notificationPrefs: usersTable.notificationPrefs })
          .from(usersTable)
          .where(eq(usersTable.id, prevBidderId))
          .limit(1);
        const [listing] = await db
          .select({ title: listingsTable.title })
          .from(listingsTable)
          .where(eq(listingsTable.id, auction.listingId))
          .limit(1);
        const title = listing?.title ?? "votre annonce";
        const notifTitle = "📉 Vous avez été surenchéri !";
        const notifBody = `Une offre de ${amountNum.toLocaleString("fr-CI")} FCFA dépasse votre mise sur « ${title} ». Enchérissez à nouveau avant la fin !`;
        await createNotification({
          userId: prevBidderId,
          type: "listing_approved",
          title: notifTitle,
          body: notifBody,
          url: `/auctions/${id}`,
        });
        if (parseNotifPrefs(prevUser?.notificationPrefs).offers) {
          await sendPushToUser(prevBidderId, {
            title: notifTitle,
            body: notifBody,
            url: `/auctions/${id}`,
            data: { screen: "Auction", auctionId: id },
          }).catch(() => {});
        }
      } catch (err) {
        logger.warn({ err }, "Failed to send outbid notification");
      }
    }).catch(() => {});
  }

  logger.info({ auctionId: id, userId: user.id, amount: amountNum }, "Bid placed");

  const [updatedAuction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, id))
    .limit(1);

  const bidCount = await getBidCount(id);
  const watching = await isWatchingAuction(id, user.id);

  res.status(201).json({
    ...updatedAuction,
    bidCount,
    isWatching: watching,
    timeLeftMs: updatedAuction ? updatedAuction.endsAt.getTime() - Date.now() : 0,
  });
});

// ── POST /auctions/:id/watch ── Toggle watch ──────────────────────────────────
router.post("/auctions/:id/watch", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = parseId(req.params["id"]);
  if (!id) { res.status(400).json({ error: "ID invalide" }); return; }

  const [auction] = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(eq(auctionsTable.id, id))
    .limit(1);
  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }

  const [existing] = await db
    .select({ auctionId: auctionWatchersTable.auctionId })
    .from(auctionWatchersTable)
    .where(
      and(
        eq(auctionWatchersTable.auctionId, id),
        eq(auctionWatchersTable.userId, user.id),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .delete(auctionWatchersTable)
      .where(
        and(
          eq(auctionWatchersTable.auctionId, id),
          eq(auctionWatchersTable.userId, user.id),
        ),
      );
    res.json({ watching: false });
  } else {
    await db
      .insert(auctionWatchersTable)
      .values({ auctionId: id, userId: user.id });
    res.json({ watching: true });
  }
});

export default router;
