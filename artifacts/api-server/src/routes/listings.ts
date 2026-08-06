import { Router, type IRouter } from "express";
import { eq, and, desc, asc, sql, like, gte, lte, count, isNotNull } from "drizzle-orm";
import { db, listingsTable, usersTable, dealersTable, dealerOffersTable, savedListingsTable, listingFeesTable, procurationsTable } from "@workspace/db";
import {
  CreateListingBody,
  UpdateListingBody,
  AddListingImageBody,
  RenewListingBody,
  SetListingOfferBody,
} from "@workspace/api-zod";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { ObjectStorageService } from "../lib/objectStorage";
import { sendSms } from "../lib/twilio";
import { sendPushToUser } from "../lib/pushNotifications";
import { sendWebPushToUser } from "../lib/webPush";

const objectStorageService = new ObjectStorageService();

const router: IRouter = Router();

function formatListing(listing: typeof listingsTable.$inferSelect, seller?: typeof usersTable.$inferSelect | null, dealer?: typeof dealersTable.$inferSelect | null) {
  // Strip internal concierge assignment — managedByAdminId is server-only
  const { managedByAdminId: _stripped, ...publicListing } = listing;
  return {
    ...publicListing,
    seller: seller
      ? { id: seller.id, name: seller.name, avatarUrl: seller.avatarUrl, createdAt: seller.createdAt }
      : undefined,
    dealer: dealer
      ? { id: dealer.id, name: dealer.name, logoUrl: dealer.logoUrl }
      : null,
  };
}

// GET /listing-fees — public, no auth required
router.get("/listing-fees", async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(fees);
});

// GET /listings/featured — MUST come before /:id
router.get("/listings/featured", async (req, res): Promise<void> => {
  const now = new Date();
  const listings = await db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(and(eq(listingsTable.status, "live"), eq(listingsTable.isFeatured, true), gte(listingsTable.featuredUntil, now)))
    .orderBy(desc(listingsTable.createdAt))
    .limit(10);

  res.json(listings.map(r => formatListing(r.listing, r.seller, r.dealer)));
});

// GET /listings/recent
router.get("/listings/recent", async (req, res): Promise<void> => {
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "12"), 10)));
  const listings = await db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(eq(listingsTable.status, "live"))
    .orderBy(desc(listingsTable.createdAt))
    .limit(limit);

  res.json(listings.map(r => formatListing(r.listing, r.seller, r.dealer)));
});

// GET /listings/summary
router.get("/listings/summary", async (req, res): Promise<void> => {
  const [total] = await db.select({ count: count() }).from(listingsTable).where(eq(listingsTable.status, "live"));

  const byType = await db
    .select({ type: listingsTable.vehicleType, count: count() })
    .from(listingsTable)
    .where(eq(listingsTable.status, "live"))
    .groupBy(listingsTable.vehicleType);

  const topMakes = await db
    .select({ make: listingsTable.make, count: count() })
    .from(listingsTable)
    .where(eq(listingsTable.status, "live"))
    .groupBy(listingsTable.make)
    .orderBy(desc(count()))
    .limit(10);

  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [recent] = await db.select({ count: count() }).from(listingsTable)
    .where(and(eq(listingsTable.status, "live"), gte(listingsTable.createdAt, yesterday)));

  res.json({
    totalListings: Number(total.count),
    byType: byType.map(r => ({ type: r.type, count: Number(r.count) })),
    topMakes: topMakes.map(r => ({ make: r.make, count: Number(r.count) })),
    recentCount: Number(recent.count),
  });
});

// GET /listings/makes
router.get("/listings/makes", async (req, res): Promise<void> => {
  const vehicleType = req.query.vehicleType as string | undefined;
  const rows = await db
    .selectDistinct({ make: listingsTable.make })
    .from(listingsTable)
    .where(and(
      eq(listingsTable.status, "live"),
      vehicleType ? eq(listingsTable.vehicleType, vehicleType as "car" | "van" | "motorbike" | "ev") : undefined,
    ))
    .orderBy(asc(listingsTable.make));

  res.json(rows.map(r => r.make));
});

// GET /listings/saved — must come before /:id
router.get("/listings/saved", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  const rows = await db
    .select({ saved: savedListingsTable, listing: listingsTable })
    .from(savedListingsTable)
    .innerJoin(listingsTable, eq(savedListingsTable.listingId, listingsTable.id))
    .where(eq(savedListingsTable.userId, user.id))
    .orderBy(desc(savedListingsTable.createdAt));

  res.json(
    rows.map((r) => ({
      id: r.saved.id,
      listingId: r.saved.listingId,
      createdAt: r.saved.createdAt,
      listing: r.listing,
    })),
  );
});

// GET /listings/my
router.get("/listings/my", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const status = (req.query.status as string) ?? "all";
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;

  const statusFilter = status !== "all"
    ? eq(listingsTable.status, status as "pending" | "live" | "rejected")
    : undefined;

  const where = and(eq(listingsTable.userId, user.id), statusFilter);

  const [listings, [{ cnt }]] = await Promise.all([
    db.select().from(listingsTable).where(where).orderBy(desc(listingsTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(where),
  ]);

  res.json({ items: listings, total: Number(cnt), page, limit });
});

// GET /listings — main browse
router.get("/listings", async (req, res): Promise<void> => {
  const { vehicleType, make, model, minPrice, maxPrice, minYear, maxYear, condition, fuelType, location, dealerId, sort } = req.query;
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;

  const conditions = [
    eq(listingsTable.status, "live"),
    vehicleType ? eq(listingsTable.vehicleType, vehicleType as "car" | "van" | "motorbike" | "ev") : undefined,
    make ? eq(listingsTable.make, String(make)) : undefined,
    model ? like(listingsTable.model, `%${String(model)}%`) : undefined,
    minPrice ? gte(listingsTable.price, parseInt(String(minPrice), 10)) : undefined,
    maxPrice ? lte(listingsTable.price, parseInt(String(maxPrice), 10)) : undefined,
    minYear ? gte(listingsTable.year, parseInt(String(minYear), 10)) : undefined,
    maxYear ? lte(listingsTable.year, parseInt(String(maxYear), 10)) : undefined,
    condition ? eq(listingsTable.condition, condition as "new" | "used") : undefined,
    fuelType ? eq(listingsTable.fuelType, fuelType as "essence" | "diesel" | "hybride" | "gpl" | "autre") : undefined,
    location ? like(listingsTable.location, `%${String(location)}%`) : undefined,
    dealerId ? eq(listingsTable.dealerId, parseInt(String(dealerId), 10)) : undefined,
  ].filter(Boolean);

  const where = and(...(conditions as Parameters<typeof and>));

  let orderBy;
  switch (sort) {
    case "price_asc": orderBy = asc(listingsTable.price); break;
    case "price_desc": orderBy = desc(listingsTable.price); break;
    case "mileage_asc": orderBy = asc(listingsTable.mileage); break;
    default: orderBy = desc(listingsTable.createdAt);
  }

  const [listings, [{ cnt }]] = await Promise.all([
    db.select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
      .where(where).orderBy(orderBy).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(where),
  ]);

  res.json({
    items: listings.map(r => formatListing(r.listing, r.seller, r.dealer)),
    total: Number(cnt),
    page,
    limit,
  });
});

// POST /listings
router.post("/listings", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = (req as AuthenticatedRequest).user;
  const data = parsed.data;

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + (data.durationDays ?? 30));

  const [listing] = await db
    .insert(listingsTable)
    .values({
      userId: user.id,
      dealerId: data.dealerId ?? null,
      title: data.title,
      make: data.make,
      model: data.model,
      year: data.year,
      price: data.price,
      minPrice: data.minPrice ?? null,
      mileage: data.mileage ?? null,
      location: data.location,
      vehicleType: data.vehicleType,
      condition: data.condition,
      fuelType: data.fuelType ?? null,
      engineSize: data.engineSize ?? null,
      color: data.color ?? null,
      description: data.description ?? null,
      images: data.images ?? [],
      features: (data.features as string[] | undefined) ?? [],
      paymentMethods: (data.paymentMethods as string[] | undefined) ?? [],
      durationDays: data.durationDays ?? 30,
      dealerRadiusKm: (data as any).dealerRadiusKm !== undefined ? (data as any).dealerRadiusKm : null,
      wantsManagedService: req.body?.wantsManagedService === true,
      managedByAdminId: await (async () => {
        if (req.body?.wantsManagedService !== true) return null;
        const [admin] = await db
          .select({ id: usersTable.id })
          .from(usersTable)
          .where(eq(usersTable.role, 'admin'))
          .limit(1);
        if (!admin) {
          console.warn('[concierge] No admin account found — managed listing created without assignment; messages will route to seller until an admin is assigned.');
          return null;
        }
        return admin.id;
      })(),
      status: "pending",
      expiresAt,
    })
    .returning();

  // Auto-create procuration record for managed (concierge) listings
  if (req.body?.wantsManagedService === true) {
    await db.insert(procurationsTable).values({
      listingId: listing.id,
      sellerId:  user.id,
      adminId:   listing.managedByAdminId ?? null,
      status:    'pending',
    }).catch(err => {
      console.error('[procuration] Failed to create procuration record:', err);
    });
  }

  res.status(201).json(formatListing(listing));
});

// GET /listings/broadcast — broadcast listings for approved dealers
router.get("/listings/broadcast", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const page  = Math.max(1, parseInt(String(req.query.page  ?? "1"),  10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;

  const [dealer] = await db.select().from(dealersTable)
    .where(and(eq(dealersTable.userId, user.id), eq(dealersTable.status, "approved"))).limit(1);
  if (!dealer) { res.status(403).json({ error: "Only approved dealers can view broadcast listings" }); return; }

  const where = isNotNull(listingsTable.dealerRadiusKm);
  const [listings, [{ cnt }]] = await Promise.all([
    db.select().from(listingsTable).where(where).orderBy(desc(listingsTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(where),
  ]);

  // Attach offer counts + this dealer's own offer for each listing
  const listingIds = listings.map(l => l.id);
  const allOffers = listingIds.length
    ? await db.select().from(dealerOffersTable).where(
        listingIds.length === 1
          ? eq(dealerOffersTable.listingId, listingIds[0])
          : sql`${dealerOffersTable.listingId} = ANY(ARRAY[${sql.join(listingIds.map(id => sql`${id}`), sql`, `)}]::int[])`
      )
    : [];

  const items = listings.map(l => ({
    ...l,
    offerCount: allOffers.filter(o => o.listingId === l.id).length,
    myOffer: allOffers.find(o => o.listingId === l.id && o.dealerId === dealer.id) ?? null,
  }));

  res.json({ items, total: Number(cnt), page, limit });
});

// GET /listings/:id
router.get("/listings/:listingId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const [row] = await db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(eq(listingsTable.id, listingId))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Listing not found" }); return; }
  res.json(formatListing(row.listing, row.seller, row.dealer));
});

// PATCH /listings/:id
router.patch("/listings/:listingId", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = UpdateListingBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (existing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  const updates = parsed.data;

  // Update the database FIRST so the listing always has a consistent state.
  const [updated] = await db.update(listingsTable)
    .set({ ...updates, status: "pending" }) // Re-submit for review on edit
    .where(eq(listingsTable.id, listingId))
    .returning();

  // After a successful DB commit, clean up storage objects for removed images.
  // Security: only delete objects that were stored under the listing-scoped path
  //   /api/storage/objects/listings/{listingId}/
  // This prevents an IDOR attack where an attacker could plant another listing's
  // image URL into their own listing and then trigger deletion by removing it.
  // Images uploaded before this scoping convention (plain /uploads/{uuid}) are
  // intentionally skipped — they are orphaned but never incorrectly deleted.
  if (updates.images !== undefined && existing.images && existing.images.length > 0) {
    const listingImagePrefix = `/api/storage/objects/listings/${listingId}/`;
    const removedUrls = existing.images.filter(
      url => !updates.images!.includes(url) && url.startsWith(listingImagePrefix),
    );
    for (const url of removedUrls) {
      try {
        const objectPath = url.replace('/api/storage', '');
        await objectStorageService.deleteObjectEntity(objectPath);
      } catch (err) {
        req.log.warn({ err, url }, 'Failed to delete removed listing image from storage');
      }
    }
  }

  res.json(formatListing(updated));

  // Price-drop notification for dealer-broadcast listings — fire and forget
  const priceDropped = parsed.data.price !== undefined && Number(parsed.data.price) < Number(existing.price);
  if (priceDropped && existing.dealerRadiusKm != null) {
    (async () => {
      try {
        // Find all dealers who have offers on this listing
        const offerRows = await db
          .select({ dealer: dealersTable })
          .from(dealerOffersTable)
          .innerJoin(dealersTable, eq(dealerOffersTable.dealerId, dealersTable.id))
          .where(eq(dealerOffersTable.listingId, listingId));

        const newPrice = Number(parsed.data.price).toLocaleString("fr-FR");
        const oldPrice = Number(existing.price).toLocaleString("fr-FR");
        const smsBody  = `📉 Baisse de prix — ${existing.title}\nNouveau prix : ${newPrice} FCFA (au lieu de ${oldPrice} FCFA).\nVoir l'annonce sur AutoMoto.`;
        const pushPayload = {
          title: `📉 Baisse de prix — ${existing.title}`,
          body:  `${newPrice} FCFA (était ${oldPrice} FCFA)`,
          data:  { url: `/dealer/marketplace` },
        };

        const userIds = [...new Set(offerRows.map(r => r.dealer.userId).filter((id): id is number => id != null))];
        const phones  = [...new Set(offerRows.map(r => r.dealer.phone).filter(Boolean))] as string[];

        await Promise.all([
          ...phones.map(phone => sendSms(phone, smsBody)),
          ...userIds.map(uid  => sendPushToUser(uid, pushPayload)),
        ]);
        req.log.info({ listingId, sms: phones.length, push: userIds.length }, "Dealer price-drop notifications sent");
      } catch (err) {
        req.log.warn({ err, listingId }, "Failed to send dealer price-drop notifications");
      }
    })();
  }
});

// DELETE /listings/:id
router.delete("/listings/:listingId", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (existing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  await db.delete(listingsTable).where(eq(listingsTable.id, listingId));
  res.json({ success: true });
});

// POST /listings/:id/sold  — seller marks their listing as sold
router.post("/listings/:listingId/sold", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (existing.userId !== user.id) { res.status(403).json({ error: "Forbidden" }); return; }
  if (existing.status !== "live") { res.status(400).json({ error: "Only live listings can be marked as sold" }); return; }

  const [updated] = await db.update(listingsTable)
    .set({ status: "sold" })
    .where(eq(listingsTable.id, listingId))
    .returning();

  res.json(formatListing(updated));
});

// POST /listings/:id/renew
router.post("/listings/:listingId/renew", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = RenewListingBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (existing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  // If a newPrice is provided for a dealer-broadcast listing, validate it is lower
  if (existing.dealerRadiusKm != null && parsed.data.newPrice != null) {
    if (parsed.data.newPrice >= existing.price) {
      res.status(400).json({ error: "Le nouveau prix doit être inférieur au prix actuel." });
      return;
    }
  }

  // For live listings, stack days on top of the existing expiry — don't reset to today
  const base = (existing.status === "live" && existing.expiresAt && new Date(existing.expiresAt) > new Date())
    ? new Date(existing.expiresAt)
    : new Date();
  const newExpiresAt = new Date(base);
  newExpiresAt.setDate(newExpiresAt.getDate() + parsed.data.durationDays);

  const [updated] = await db
    .update(listingsTable)
    .set({ status: "pending", expiresAt: newExpiresAt })
    .where(eq(listingsTable.id, listingId))
    .returning();

  res.json(formatListing(updated));
});

// POST /listings/:id/offer — set a price-drop offer (or cancel it by raising price)
router.post("/listings/:listingId/offer", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = SetListingOfferBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (existing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }
  if (existing.status !== "live") { res.status(400).json({ error: "Listing must be live to set an offer" }); return; }

  const { newPrice } = parsed.data;
  const isDealer = existing.dealerRadiusKm != null;

  let updateValues: Partial<typeof listingsTable.$inferInsert>;
  if (newPrice < existing.price) {
    // ── Enforce one-time reduction ──────────────────────────────────────────
    if (existing.priceReductionUsed) {
      res.status(400).json({ error: "Vous avez déjà utilisé votre réduction de prix pour cette annonce. Une seule réduction est autorisée par campagne." });
      return;
    }
    // ── Enforce 5% minimum reduction ────────────────────────────────────────
    const minPrice = Math.floor(existing.price * 0.95);
    if (newPrice > minPrice) {
      res.status(400).json({ error: "La réduction doit être d'au moins 5% du prix actuel." });
      return;
    }
    updateValues = {
      price: newPrice,
      originalPrice: existing.originalPrice ?? existing.price,
      priceReductionUsed: true,
    };
  } else {
    // Price same or higher — clear offer (but priceReductionUsed stays true)
    updateValues = { price: newPrice, originalPrice: null };
  }

  const [updated] = await db.update(listingsTable).set(updateValues).where(eq(listingsTable.id, listingId)).returning();

  // ── Push notifications on price drop ──────────────────────────────────────
  if (newPrice < existing.price) {
    const fmtPrice = new Intl.NumberFormat("fr-FR").format(newPrice);
    const pushPayload = {
      title: `🏷️ Baisse de prix — ${existing.title ?? "Annonce"}`,
      body: `Le prix a été réduit à ${fmtPrice} FCFA. Consultez l'annonce avant qu'il ne soit trop tard !`,
      url: `/listings/${listingId}`,
    };

    // Notify all users who saved this listing
    const savedRows = await db
      .select({ userId: savedListingsTable.userId })
      .from(savedListingsTable)
      .where(eq(savedListingsTable.listingId, listingId));

    const savedUserIds = [...new Set(savedRows.map(r => r.userId))];

    // For dealer-broadcast listings, also notify users with active dealer offers
    let dealerOfferUserIds: number[] = [];
    if (isDealer) {
      const offerRows = await db
        .select({ userId: dealersTable.userId })
        .from(dealerOffersTable)
        .innerJoin(dealersTable, eq(dealerOffersTable.dealerId, dealersTable.id))
        .where(and(eq(dealerOffersTable.listingId, listingId), eq(dealerOffersTable.status, "pending")));
      dealerOfferUserIds = offerRows
        .map(r => r.userId)
        .filter((id): id is number => id != null);
    }

    const allUserIds = [...new Set([...savedUserIds, ...dealerOfferUserIds])];

    await Promise.allSettled(
      allUserIds.map(userId =>
        Promise.allSettled([
          sendPushToUser(userId, pushPayload),
          sendWebPushToUser(userId, pushPayload),
        ])
      )
    );
  }

  res.json(formatListing(updated));
});

// POST /listings/:id/images
router.post("/listings/:listingId/images", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = AddListingImageBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (existing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  const updatedImages = [...(existing.images ?? []), parsed.data.imageUrl];
  const [updated] = await db.update(listingsTable).set({ images: updatedImages }).where(eq(listingsTable.id, listingId)).returning();
  res.json(formatListing(updated));
});

// PUT /listings/:id/save — save a listing
router.put("/listings/:listingId/save", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const user = (req as AuthenticatedRequest).user;

  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }

  // Upsert — ignore conflict if already saved
  await db
    .insert(savedListingsTable)
    .values({ userId: user.id, listingId })
    .onConflictDoNothing();

  res.json({ saved: true });
});

// DELETE /listings/:id/save — unsave a listing
router.delete("/listings/:listingId/save", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const user = (req as AuthenticatedRequest).user;
  await db
    .delete(savedListingsTable)
    .where(and(eq(savedListingsTable.userId, user.id), eq(savedListingsTable.listingId, listingId)));

  res.json({ saved: false });
});

// POST /listings/:id/view
// POST /listings/:listingId/confirm-available — seller confirms vehicle is still for sale
router.post("/listings/:listingId/confirm-available", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const [updated] = await db
    .update(listingsTable)
    // Set to now so the checker won't re-select this listing for another 7 days
    .set({ availabilityCheckSentAt: new Date() })
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.userId, user.id)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
  req.log.info({ listingId, userId: user.id }, "Listing availability confirmed by seller");
  res.json({ ok: true });
});

router.post("/listings/:listingId/view", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  await db.update(listingsTable)
    .set({ views: sql`${listingsTable.views} + 1` })
    .where(eq(listingsTable.id, listingId));

  res.json({ success: true });
});

export default router;
