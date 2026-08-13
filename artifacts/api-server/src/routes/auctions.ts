/**
 * @module routes/auctions
 *
 * Third selling path: auction listings.
 * - POST /auctions              — seller creates an auction for an approved listing
 * - GET  /auctions              — browse live/scheduled auctions (public)
 * - GET  /auctions/:id          — single auction with bid history (public)
 * - POST /auctions/:id/bids     — authenticated buyer places a bid
 * - GET  /auctions/:id/watch    — check if authenticated user is watching (auth)
 * - POST /auctions/:id/watch    — follow an auction (auth)
 * - DELETE /auctions/:id/watch  — unfollow an auction (auth)
 * - GET  /listings/:id/auction  — get auction record for a listing (public)
 */
import { Router } from "express";
import {
  db,
  auctionsTable,
  bidsTable,
  listingsTable,
  usersTable,
} from "@workspace/db";
import { eq, desc, and, gt, sql } from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import type { AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";

const router = Router();

// ─── Helper: get watcher user IDs for an auction ─────────────────────────────
async function getWatcherIds(auctionId: number): Promise<number[]> {
  const result = await db.execute(
    sql`SELECT user_id FROM auction_watchers WHERE auction_id = ${auctionId}`,
  );
  return (result.rows as { user_id: number }[]).map((r) => Number(r.user_id));
}

// ─── Helper: activate auction if startTime has passed ────────────────────────
async function maybeActivate(auctionId: number) {
  await db
    .update(auctionsTable)
    .set({ status: "active" })
    .where(
      and(
        eq(auctionsTable.id, auctionId),
        eq(auctionsTable.status, "scheduled"),
        gt(sql`NOW()`, auctionsTable.startTime),
      ),
    );
}

// ─── Helper: close expired auctions, notify all parties ──────────────────────
async function maybeClose(auctionId: number) {
  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, auctionId))
    .limit(1);

  if (!auction) return;
  if (auction.status === "ended" || auction.status === "cancelled") return;

  const now = new Date();
  if (auction.endTime > now) return;

  // Find the winning bid (highest amount)
  const [topBid] = await db
    .select({ id: bidsTable.id, userId: bidsTable.userId, amount: bidsTable.amount })
    .from(bidsTable)
    .where(eq(bidsTable.auctionId, auctionId))
    .orderBy(desc(bidsTable.amount))
    .limit(1);

  const [listing] = await db
    .select({ title: listingsTable.title, userId: listingsTable.userId })
    .from(listingsTable)
    .where(eq(listingsTable.id, auction.listingId))
    .limit(1);

  const reserveMet =
    !auction.reservePrice || (topBid && topBid.amount >= auction.reservePrice);

  if (topBid && reserveMet) {
    await db
      .update(auctionsTable)
      .set({ status: "ended", winnerUserId: topBid.userId })
      .where(eq(auctionsTable.id, auctionId));

    // Mark listing as sold
    await db
      .update(listingsTable)
      .set({ status: "sold" })
      .where(eq(listingsTable.id, auction.listingId));

    if (listing) {
      const priceStr = topBid.amount.toLocaleString("fr-CI");

      // Notify winner
      createNotification({
        userId: topBid.userId,
        type: "listing_approved",
        title: "🏆 Vous avez remporté l'enchère !",
        body: `Félicitations ! Vous avez remporté « ${listing.title} » avec une offre de ${priceStr} FCFA. Contactez le vendeur pour finaliser la transaction.`,
        url: `/encheres/${auctionId}`,
      });

      // Notify seller
      createNotification({
        userId: listing.userId,
        type: "listing_approved",
        title: "🎉 Enchère terminée — véhicule vendu !",
        body: `L'enchère pour « ${listing.title} » est terminée. Prix de vente : ${priceStr} FCFA. Contactez l'acheteur pour finaliser.`,
        url: `/encheres/${auctionId}`,
      });

      // Notify watchers (excluding winner and seller already notified)
      const alreadyNotified = new Set([topBid.userId, listing.userId]);
      const watcherIds = await getWatcherIds(auctionId);
      for (const watcherId of watcherIds) {
        if (!alreadyNotified.has(watcherId)) {
          createNotification({
            userId: watcherId,
            type: "listing_approved",
            title: "🏁 Enchère terminée",
            body: `L'enchère pour « ${listing.title} » s'est terminée à ${priceStr} FCFA.`,
            url: `/encheres/${auctionId}`,
          });
        }
      }
    }
  } else {
    // No valid winner — ended without a sale
    await db
      .update(auctionsTable)
      .set({ status: "ended" })
      .where(eq(auctionsTable.id, auctionId));

    // Return listing to live so seller can relist
    await db
      .update(listingsTable)
      .set({ status: "live" })
      .where(eq(listingsTable.id, auction.listingId));

    if (listing) {
      const watcherIds = await getWatcherIds(auctionId);
      const notifiedIds = new Set([listing.userId]);
      for (const watcherId of [listing.userId, ...watcherIds]) {
        if (notifiedIds.has(watcherId)) continue;
        notifiedIds.add(watcherId);
        createNotification({
          userId: watcherId,
          type: "listing_approved",
          title: "🔚 Enchère sans résultat",
          body: `L'enchère pour « ${listing.title} » s'est terminée sans acquéreur.`,
          url: `/encheres/${auctionId}`,
        });
      }
      // Notify seller too
      createNotification({
        userId: listing.userId,
        type: "listing_approved",
        title: "🔚 Enchère terminée sans vente",
        body: `L'enchère pour « ${listing.title} » n'a pas atteint le prix de réserve ou n'a reçu aucune offre. Vous pouvez la remettre en vente.`,
        url: `/account`,
      });
    }
  }
}

// ─── POST /auctions ── Create auction for a listing ──────────────────────────
router.post("/auctions", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const {
    listingId,
    startPrice,
    reservePrice,
    durationDays = 7,
    startDelayHours = 0,
  } = req.body ?? {};

  if (!listingId || startPrice == null) {
    res.status(400).json({ error: "listingId et startPrice sont requis" });
    return;
  }

  const dur = Number(durationDays);
  if (![1, 2, 3, 5, 7, 14].includes(dur)) {
    res.status(400).json({ error: "durationDays doit être 1, 2, 3, 5, 7 ou 14" });
    return;
  }

  if (Number(startPrice) < 1) {
    res.status(400).json({ error: "startPrice doit être ≥ 1 XOF" });
    return;
  }

  // Listing must belong to this user and be live or pending
  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, Number(listingId)), eq(listingsTable.userId, user.id)))
    .limit(1);
  if (!listing) { res.status(404).json({ error: "Annonce introuvable" }); return; }
  if (!["live", "pending"].includes(listing.status)) {
    res.status(400).json({ error: "Seules les annonces actives ou en attente peuvent être mises aux enchères" });
    return;
  }

  // Check no existing active/scheduled auction for this listing
  const [existing] = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(
      and(
        eq(auctionsTable.listingId, Number(listingId)),
        sql`${auctionsTable.status} IN ('scheduled','active')`,
      ),
    )
    .limit(1);
  if (existing) {
    res.status(409).json({ error: "Une enchère est déjà active pour cette annonce" });
    return;
  }

  const startTime = new Date();
  startTime.setHours(startTime.getHours() + Math.max(0, Number(startDelayHours)));

  const endTime = new Date(startTime);
  endTime.setDate(endTime.getDate() + dur);

  const status = startTime <= new Date() ? "active" : "scheduled";

  const [auction] = await db
    .insert(auctionsTable)
    .values({
      listingId: Number(listingId),
      startPrice: Number(startPrice),
      reservePrice: reservePrice != null ? Number(reservePrice) : null,
      startTime,
      endTime,
      status,
    })
    .returning();

  req.log.info({ auctionId: auction.id, listingId, userId: user.id }, "Auction created");
  res.status(201).json(auction);
});

// ─── GET /auctions ── Browse live + scheduled auctions ───────────────────────
router.get("/auctions", async (req, res): Promise<void> => {
  const page  = Math.max(1, Number(req.query["page"] ?? 1));
  const limit = Math.min(50, Math.max(1, Number(req.query["limit"] ?? 20)));
  const offset = (page - 1) * limit;

  // Auto-close any expired auctions before listing
  const expired = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(
      and(
        sql`${auctionsTable.status} IN ('scheduled','active')`,
        sql`${auctionsTable.endTime} < NOW()`,
      ),
    );
  await Promise.all(expired.map((a) => maybeClose(a.id)));

  // Auto-activate any scheduled auctions whose startTime has passed
  await db
    .update(auctionsTable)
    .set({ status: "active" })
    .where(
      and(
        eq(auctionsTable.status, "scheduled"),
        sql`${auctionsTable.startTime} <= NOW()`,
      ),
    );

  const rows = await db
    .select({
      auction: auctionsTable,
      listing: {
        id: listingsTable.id,
        title: listingsTable.title,
        make: listingsTable.make,
        model: listingsTable.model,
        year: listingsTable.year,
        images: listingsTable.images,
        location: listingsTable.location,
        vehicleType: listingsTable.vehicleType,
        condition: listingsTable.condition,
        mileage: listingsTable.mileage,
      },
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .where(
      and(
        sql`${auctionsTable.status} IN ('scheduled','active')`,
        eq(listingsTable.status, "live"),
      ),
    )
    .orderBy(auctionsTable.endTime)
    .limit(limit)
    .offset(offset);

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .where(
      and(
        sql`${auctionsTable.status} IN ('scheduled','active')`,
        eq(listingsTable.status, "live"),
      ),
    );

  res.json({
    items: rows.map((r) => ({ ...r.auction, listing: r.listing })),
    total: Number(total),
    page,
    limit,
  });
});

// ─── GET /auctions/:id ── Single auction with recent bids ────────────────────
router.get("/auctions/:id", async (req, res): Promise<void> => {
  const auctionId = Number(req.params["id"]);
  if (isNaN(auctionId)) { res.status(400).json({ error: "ID invalide" }); return; }

  await maybeActivate(auctionId);
  await maybeClose(auctionId);

  const [row] = await db
    .select({
      auction: auctionsTable,
      listing: {
        id: listingsTable.id,
        title: listingsTable.title,
        make: listingsTable.make,
        model: listingsTable.model,
        year: listingsTable.year,
        images: listingsTable.images,
        location: listingsTable.location,
        vehicleType: listingsTable.vehicleType,
        condition: listingsTable.condition,
        mileage: listingsTable.mileage,
        description: listingsTable.description,
        fuelType: listingsTable.fuelType,
        transmission: listingsTable.transmission,
        color: listingsTable.color,
        userId: listingsTable.userId,
      },
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .where(eq(auctionsTable.id, auctionId))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Enchère introuvable" }); return; }

  // Last 50 bids with bidder name
  const bids = await db
    .select({
      id: bidsTable.id,
      amount: bidsTable.amount,
      createdAt: bidsTable.createdAt,
      bidderName: usersTable.name,
      bidderId: bidsTable.userId,
    })
    .from(bidsTable)
    .leftJoin(usersTable, eq(bidsTable.userId, usersTable.id))
    .where(eq(bidsTable.auctionId, auctionId))
    .orderBy(desc(bidsTable.createdAt))
    .limit(50);

  res.json({ ...row.auction, listing: row.listing, bids });
});

// ─── GET /auctions/:id/watch ── Check watch status ───────────────────────────
router.get("/auctions/:id/watch", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const auctionId = Number(req.params["id"]);
  if (isNaN(auctionId)) { res.status(400).json({ error: "ID invalide" }); return; }

  const result = await db.execute(
    sql`SELECT 1 FROM auction_watchers WHERE user_id = ${user.id} AND auction_id = ${auctionId}`,
  );
  res.json({ watching: result.rows.length > 0 });
});

// ─── POST /auctions/:id/watch ── Follow an auction ───────────────────────────
router.post("/auctions/:id/watch", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const auctionId = Number(req.params["id"]);
  if (isNaN(auctionId)) { res.status(400).json({ error: "ID invalide" }); return; }

  // Verify auction exists
  const [auction] = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(eq(auctionsTable.id, auctionId))
    .limit(1);
  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }

  await db.execute(
    sql`INSERT INTO auction_watchers (user_id, auction_id)
        VALUES (${user.id}, ${auctionId})
        ON CONFLICT (user_id, auction_id) DO NOTHING`,
  );

  res.json({ watching: true });
});

// ─── DELETE /auctions/:id/watch ── Unfollow an auction ───────────────────────
router.delete("/auctions/:id/watch", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const auctionId = Number(req.params["id"]);
  if (isNaN(auctionId)) { res.status(400).json({ error: "ID invalide" }); return; }

  await db.execute(
    sql`DELETE FROM auction_watchers WHERE user_id = ${user.id} AND auction_id = ${auctionId}`,
  );

  res.json({ watching: false });
});

// ─── GET /listings/:id/auction ── Auction for a listing ──────────────────────
router.get("/listings/:id/auction", async (req, res): Promise<void> => {
  const listingId = Number(req.params["id"]);
  if (isNaN(listingId)) { res.status(400).json({ error: "ID invalide" }); return; }

  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.listingId, listingId))
    .orderBy(desc(auctionsTable.id))
    .limit(1);

  if (!auction) { res.status(404).json({ error: "Aucune enchère pour cette annonce" }); return; }
  res.json(auction);
});

// ─── POST /auctions/:id/bids ── Place a bid ───────────────────────────────────
router.post("/auctions/:id/bids", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const auctionId = Number(req.params["id"]);
  if (isNaN(auctionId)) { res.status(400).json({ error: "ID invalide" }); return; }

  const { amount } = req.body ?? {};
  if (!amount || Number(amount) < 1) {
    res.status(400).json({ error: "Montant invalide" });
    return;
  }

  await maybeActivate(auctionId);
  await maybeClose(auctionId);

  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, auctionId))
    .limit(1);

  if (!auction) { res.status(404).json({ error: "Enchère introuvable" }); return; }
  if (auction.status !== "active") {
    res.status(400).json({ error: "Cette enchère n'est pas ouverte" });
    return;
  }

  // Seller cannot bid on their own auction
  const [listing] = await db
    .select({ userId: listingsTable.userId, title: listingsTable.title })
    .from(listingsTable)
    .where(eq(listingsTable.id, auction.listingId))
    .limit(1);

  if (listing?.userId === user.id) {
    res.status(403).json({ error: "Vous ne pouvez pas enchérir sur votre propre annonce" });
    return;
  }

  const minBid = auction.currentBidAmount
    ? auction.currentBidAmount + 1
    : auction.startPrice;

  if (Number(amount) < minBid) {
    res.status(400).json({
      error: `L'offre doit être ≥ ${minBid.toLocaleString("fr-CI")} FCFA`,
      minBid,
    });
    return;
  }

  // Remember previous top bidder before inserting (for outbid alert)
  let prevTopBidderId: number | null = null;
  if (auction.currentBidAmount) {
    const [prevTop] = await db
      .select({ userId: bidsTable.userId })
      .from(bidsTable)
      .where(
        and(
          eq(bidsTable.auctionId, auctionId),
          eq(bidsTable.amount, auction.currentBidAmount),
        ),
      )
      .orderBy(desc(bidsTable.createdAt))
      .limit(1);
    prevTopBidderId = prevTop?.userId ?? null;
  }

  const [bid] = await db
    .insert(bidsTable)
    .values({ auctionId, userId: user.id, amount: Number(amount) })
    .returning();

  // Update auction cache
  await db
    .update(auctionsTable)
    .set({
      currentBidAmount: Number(amount),
      bidCount: sql`${auctionsTable.bidCount} + 1`,
    })
    .where(eq(auctionsTable.id, auctionId));

  const listingTitle = listing?.title ?? "votre annonce";
  const amountStr = Number(amount).toLocaleString("fr-CI");

  // Fire-and-forget notifications (don't block the response)
  Promise.resolve().then(async () => {
    const watcherIds = await getWatcherIds(auctionId);
    const alreadyNotified = new Set<number>([user.id]);

    // Outbid alert — previous top bidder
    if (prevTopBidderId && prevTopBidderId !== user.id) {
      alreadyNotified.add(prevTopBidderId);
      createNotification({
        userId: prevTopBidderId,
        type: "offer_received",
        title: "⬆️ Vous avez été surenchéri !",
        body: `Une offre de ${amountStr} FCFA dépasse votre mise sur « ${listingTitle} ». Enchérissez à nouveau avant la fin !`,
        url: `/encheres/${auctionId}`,
      });
    }

    // Seller alert — new bid on their auction
    if (listing?.userId && !alreadyNotified.has(listing.userId)) {
      alreadyNotified.add(listing.userId);
      createNotification({
        userId: listing.userId,
        type: "offer_received",
        title: "💰 Nouvelle offre sur votre enchère",
        body: `Une offre de ${amountStr} FCFA a été placée sur « ${listingTitle} ».`,
        url: `/encheres/${auctionId}`,
      });
    }

    // Watchers alert — new bid on a followed auction
    for (const watcherId of watcherIds) {
      if (alreadyNotified.has(watcherId)) continue;
      alreadyNotified.add(watcherId);
      createNotification({
        userId: watcherId,
        type: "offer_received",
        title: "🔔 Nouvelle offre sur une enchère suivie",
        body: `Une offre de ${amountStr} FCFA vient d'être placée sur « ${listingTitle} ».`,
        url: `/encheres/${auctionId}`,
      });
    }
  }).catch(() => {});

  req.log.info({ auctionId, userId: user.id, amount }, "Bid placed");
  res.status(201).json({ ...bid, minNextBid: Number(amount) + 1 });
});

export default router;
