import { Router, type IRouter } from "express";
import { eq, and, ne, desc, isNotNull, sql, or } from "drizzle-orm";
import {
  db, dealerOffersTable, dealersTable, listingsTable, usersTable, conversationsTable,
} from "@workspace/db";
import { CreateDealerOfferBody, RespondDealerOfferBody } from "@workspace/api-zod";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";

const router: IRouter = Router();

// GET /listings/my/dealer-offers  — seller (or assigned concierge admin) sees ALL offers across broadcast listings
// (must come before /listings/:listingId/dealer-offers to avoid param capture)
router.get("/listings/my/dealer-offers", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  // Include listings owned by the user OR managed concierge listings assigned to this admin
  const broadcastListings = await db
    .select()
    .from(listingsTable)
    .where(and(
      isNotNull(listingsTable.dealerRadiusKm),
      or(
        eq(listingsTable.userId, user.id),
        eq(listingsTable.managedByAdminId, user.id),
      ),
    ))
    .orderBy(desc(listingsTable.createdAt));

  if (!broadcastListings.length) { res.json([]); return; }

  // All offers for those listings in one query
  const listingIds = broadcastListings.map(l => l.id);
  const allOffers = await db
    .select({ offer: dealerOffersTable, dealer: dealersTable })
    .from(dealerOffersTable)
    .leftJoin(dealersTable, eq(dealerOffersTable.dealerId, dealersTable.id))
    .where(
      listingIds.length === 1
        ? eq(dealerOffersTable.listingId, listingIds[0])
        : sql`${dealerOffersTable.listingId} = ANY(ARRAY[${sql.join(listingIds.map(id => sql`${id}`), sql`, `)}]::int[])`
    )
    .orderBy(desc(dealerOffersTable.createdAt));

  const result = broadcastListings.map(listing => ({
    listing: {
      id:            listing.id,
      title:         listing.title,
      price:         listing.price,
      images:        listing.images,
      dealerRadiusKm: listing.dealerRadiusKm,
      status:        listing.status,
    },
    offers: allOffers
      .filter(r => r.offer.listingId === listing.id)
      .map(r => formatOffer(r.offer, r.dealer)),
  }));

  res.json(result);
});

function formatOffer(
  offer: typeof dealerOffersTable.$inferSelect,
  dealer?: typeof dealersTable.$inferSelect | null,
) {
  return {
    ...offer,
    dealer: dealer
      ? { id: dealer.id, name: dealer.name, logoUrl: dealer.logoUrl, phone: dealer.phone, city: dealer.city }
      : null,
  };
}

// GET /listings/:id/dealer-offers  — listing owner or assigned concierge admin sees all offers
router.get("/listings/:listingId/dealer-offers", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(req.params.listingId as string, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  // Allow the listing owner OR the assigned concierge admin
  const [listing] = await db.select().from(listingsTable)
    .where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const canView = listing.userId === user.id ||
    (listing.wantsManagedService && listing.managedByAdminId != null && listing.managedByAdminId === user.id);
  if (!canView) { res.status(403).json({ error: "Not your listing" }); return; }

  const rows = await db
    .select({ offer: dealerOffersTable, dealer: dealersTable })
    .from(dealerOffersTable)
    .leftJoin(dealersTable, eq(dealerOffersTable.dealerId, dealersTable.id))
    .where(eq(dealerOffersTable.listingId, listingId))
    .orderBy(desc(dealerOffersTable.createdAt));

  res.json(rows.map(r => formatOffer(r.offer, r.dealer)));
});

// POST /listings/:id/dealer-offers  — approved dealer submits an offer
router.post("/listings/:listingId/dealer-offers", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(req.params.listingId as string, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  // Must be an approved dealer
  const [dealer] = await db.select().from(dealersTable)
    .where(and(eq(dealersTable.userId, user.id), eq(dealersTable.status, "approved"))).limit(1);
  if (!dealer) { res.status(403).json({ error: "Only approved dealers may submit offers" }); return; }

  // Listing must exist and have dealer broadcast enabled
  const [listing] = await db.select().from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), isNotNull(listingsTable.dealerRadiusKm))).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found or not broadcast to dealers" }); return; }

  // Cannot offer on your own listing
  if (listing.userId === user.id) { res.status(400).json({ error: "Cannot offer on your own listing" }); return; }

  const parsed = CreateDealerOfferBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message }); return; }

  // Upsert: one offer per dealer per listing (update if already exists)
  const existing = await db.select().from(dealerOffersTable)
    .where(and(eq(dealerOffersTable.listingId, listingId), eq(dealerOffersTable.dealerId, dealer.id))).limit(1);

  let offer: typeof dealerOffersTable.$inferSelect;
  if (existing.length) {
    [offer] = await db.update(dealerOffersTable)
      .set({ amount: parsed.data.amount, message: parsed.data.message ?? null, status: "pending", updatedAt: new Date() })
      .where(eq(dealerOffersTable.id, existing[0].id))
      .returning();
  } else {
    [offer] = await db.insert(dealerOffersTable)
      .values({ listingId, dealerId: dealer.id, amount: parsed.data.amount, message: parsed.data.message ?? null })
      .returning();
  }

  // Notify the assigned admin (for managed listings) or the seller.
  // listing.userId is notNull in schema; managedByAdminId uses != null so id 0 would still route correctly.
  const notifyUserId = (listing.wantsManagedService && listing.managedByAdminId != null)
    ? listing.managedByAdminId
    : listing.userId;
  createNotification({
    userId: notifyUserId,
    type: "offer_received",
    title: "💼 Nouvelle offre d'un concessionnaire",
    body: `${dealer.name} vous propose ${parsed.data.amount.toLocaleString("fr-FR")} FCFA pour "${listing.title}".`,
    url: "/account?tab=offres",
  });

  res.status(201).json(formatOffer(offer, dealer));
});

// PATCH /listings/:id/dealer-offers/:offerId  — listing owner accepts/rejects
router.patch("/listings/:listingId/dealer-offers/:offerId", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(req.params.listingId as string, 10);
  const offerId   = parseInt(req.params.offerId   as string, 10);
  if (isNaN(listingId) || isNaN(offerId)) { res.status(400).json({ error: "Invalid params" }); return; }

  // Verify listing ownership — the seller OR the assigned concierge admin may respond
  const [listing] = await db.select().from(listingsTable)
    .where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const canRespond = listing.userId === user.id ||
    (listing.wantsManagedService && listing.managedByAdminId != null && listing.managedByAdminId === user.id);
  if (!canRespond) { res.status(403).json({ error: "Not your listing" }); return; }

  const parsed = RespondDealerOfferBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message }); return; }

  const [updated] = await db.update(dealerOffersTable)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(and(eq(dealerOffersTable.id, offerId), eq(dealerOffersTable.listingId, listingId)))
    .returning();
  if (!updated) { res.status(404).json({ error: "Offer not found" }); return; }

  // When the seller accepts one offer, auto-reject all remaining pending offers
  // and auto-create/resume a conversation between the dealer (userId) and the seller
  if (parsed.data.status === "accepted") {
    await db.update(dealerOffersTable)
      .set({ status: "rejected", updatedAt: new Date() })
      .where(and(
        eq(dealerOffersTable.listingId, listingId),
        ne(dealerOffersTable.id, offerId),
        eq(dealerOffersTable.status, "pending"),
      ));

    // Ensure a conversation exists so both parties can coordinate the transaction
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, updated.dealerId)).limit(1);
    if (dealer) {
      // Check if a conversation already exists for this listing+buyer(dealer owner) pair
      const existingConvs = await db.select({ id: conversationsTable.id })
        .from(conversationsTable)
        .where(and(
          eq(conversationsTable.listingId, listingId),
          eq(conversationsTable.buyerId, dealer.userId),
        ))
        .limit(1);

      if (existingConvs.length === 0) {
        // Create a new conversation routed to the seller
        await db.insert(conversationsTable).values({
          listingId,
          buyerId: dealer.userId,
          sellerId: listing.userId,
        }).onConflictDoNothing();
      }

      // Notify the dealer that the offer was accepted with a link to messages
      await createNotification({
        userId: dealer.userId,
        type:   "listing_approved",
        title:  "✅ Offre acceptée",
        body:   `Votre offre pour "${listing.title}" a été acceptée. Vous pouvez maintenant contacter le vendeur.`,
        url:    "/messages",
      });
    }
  }

  // Notify dealer when their offer is rejected
  if (parsed.data.status === "rejected") {
    const [rejectedDeal] = await db.select().from(dealersTable).where(eq(dealersTable.id, updated.dealerId)).limit(1);
    if (rejectedDeal) {
      await createNotification({
        userId: rejectedDeal.userId,
        type:   "listing_rejected",
        title:  "❌ Offre refusée",
        body:   `Votre offre pour "${listing.title}" a été refusée par le vendeur.`,
        url:    `/listings/${listingId}`,
      });
    }
  }

  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, updated.dealerId)).limit(1);
  res.json(formatOffer(updated, dealer));
});

export default router;
