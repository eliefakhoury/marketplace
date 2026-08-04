import { Router, type IRouter } from "express";
import { eq, and, desc, gt } from "drizzle-orm";
import { db, bidsTable, listingsTable, usersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { sendPushToUser } from "../lib/pushNotifications";
import { sendSms } from "../lib/twilio";

const router: IRouter = Router();

function parsePlaceBidBody(body: unknown): { amount: number } | null {
  if (!body || typeof body !== "object") return null;
  const { amount } = body as Record<string, unknown>;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1) return null;
  return { amount };
}

// GET /listings/:id/bids — public bid history (newest first)
router.get("/listings/:id/bids", async (req, res): Promise<void> => {
  const listingId = parseInt(req.params.id, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listing id" }); return; }

  const rows = await db
    .select({ bid: bidsTable, bidder: usersTable })
    .from(bidsTable)
    .leftJoin(usersTable, eq(bidsTable.userId, usersTable.id))
    .where(eq(bidsTable.listingId, listingId))
    .orderBy(desc(bidsTable.createdAt));

  res.json(
    rows.map(r => ({
      ...r.bid,
      bidder: r.bidder ? { name: r.bidder.name, avatarUrl: r.bidder.avatarUrl } : null,
    })),
  );
});

// POST /listings/:id/bids — place a bid
router.post("/listings/:id/bids", requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(req.params.id, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listing id" }); return; }

  const parsed = parsePlaceBidBody(req.body);
  if (!parsed) { res.status(400).json({ error: "amount must be a positive integer" }); return; }

  const user = (req as AuthenticatedRequest).user;

  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(eq(listingsTable.id, listingId))
    .limit(1);

  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.listingType !== "auction") { res.status(400).json({ error: "This listing is not an auction" }); return; }
  if (listing.userId === user.id) { res.status(403).json({ error: "You cannot bid on your own listing" }); return; }
  if (listing.status !== "live") { res.status(400).json({ error: "Auction is not active" }); return; }
  if (listing.auctionEndsAt && new Date() > new Date(listing.auctionEndsAt)) {
    res.status(400).json({ error: "Auction has ended" }); return;
  }

  const { amount } = parsed;

  // Must beat current bid (or startingBid if no bids yet)
  const floor = listing.currentBid ?? listing.startingBid ?? 1;
  if (amount <= floor) {
    res.status(400).json({
      error: listing.currentBid
        ? `Bid must be higher than the current bid of ${listing.currentBid.toLocaleString("fr-FR")} FCFA`
        : `Bid must be at least ${floor.toLocaleString("fr-FR")} FCFA`,
    });
    return;
  }

  // Insert bid and update cached counters in parallel
  const [newBid] = await db.insert(bidsTable).values({ listingId, userId: user.id, amount }).returning();

  await db.update(listingsTable)
    .set({ currentBid: amount, bidCount: (listing.bidCount ?? 0) + 1 })
    .where(eq(listingsTable.id, listingId));

  res.status(201).json(newBid);

  // Fire-and-forget: notify seller of new bid
  (async () => {
    try {
      const bidderName = user.name ?? `Enchérisseur #${user.id}`;
      const formatted  = amount.toLocaleString("fr-FR");
      const smsBody    = `🔨 Nouvelle enchère — ${listing.title}\n${bidderName} a enchéri ${formatted} FCFA.\nConsultez votre annonce sur AutoMoto.`;
      const pushPayload = {
        title: `🔨 Nouvelle enchère — ${listing.title}`,
        body:  `${bidderName} · ${formatted} FCFA`,
        data:  { url: `/listings/${listingId}` },
      };

      const [seller] = await db.select({ phone: usersTable.phone })
        .from(usersTable).where(eq(usersTable.id, listing.userId)).limit(1);

      await Promise.all([
        seller?.phone ? sendSms(seller.phone, smsBody) : Promise.resolve(),
        sendPushToUser(listing.userId, pushPayload),
      ]);
    } catch (err) {
      req.log.warn({ err, listingId }, "Failed to notify seller of new bid");
    }
  })();
});

export default router;
