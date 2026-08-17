/**
 * @module controllers/listing
 *
 * Thin Express request handlers for listing endpoints.
 *
 * All database access is delegated to `repositories/listing.repository.ts`.
 * All business logic is delegated to `services/listing.service.ts`.
 * Response shaping is delegated to `formatters/listing.formatter.ts`.
 */
import { Request, Response } from "express";
import {
  CreateListingBody,
  UpdateListingBody,
  AddListingImageBody,
  RenewListingBody,
  SetListingOfferBody,
} from "@workspace/api-zod";
import {
  findListingFees,
  findFeaturedListings,
  findRecentListings,
  getListingsSummary,
  findDistinctMakes,
  findDistinctModels,
  browseListings,
  findListingById,
  findListingBySlug,
  findMyListings,
  findSavedListings,
  findBroadcastListings,
  findOffersByListingIds,
  updateSavedListingFolder,
} from "../repositories/listing.repository";
import {
  createNewListing,
  editListing,
  removeListingById,
  markListingSold,
  renewListing,
  setListingOffer,
  addListingImage,
  saveListingForUser,
  unsaveListingForUser,
  confirmAvailability,
  recordView,
} from "../services/listing.service";
import { formatListing } from "../formatters/listing.formatter";
import { parseIntParam, parseIntQuery } from "../lib/parseIntParam";
import { db, dealersTable, listingsTable, usersTable, dealerFollowersTable } from "@workspace/db";
import { eq, and, inArray, count, sql } from "drizzle-orm";
import { getTierConfig } from "../lib/sellerTiers";
import { createNotification } from "../lib/notifications";
import type { AuthenticatedRequest } from "../middlewares/auth";
import type { ListingSortKey } from "../repositories/listing.repository";
import { validateSession } from "../services/auth.service";
import { getBlockedUserIds } from "../repositories/user.repository";

/**
 * Resolves the blocked user IDs for the authenticated user from an optional
 * Bearer token, returning an empty array for unauthenticated requests.
 */
async function resolveBlockedUserIds(req: Request): Promise<number[]> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return [];
  const token = authHeader.slice(7);
  const session = await validateSession(token);
  if (!session) return [];
  return getBlockedUserIds(session.user.id);
}

// ── Public reads ──────────────────────────────────────────────────────────────

/** GET /listing-fees */
export async function handleGetListingFees(_req: Request, res: Response): Promise<void> {
  res.json(await findListingFees());
}

/** GET /listings/featured */
export async function handleGetFeaturedListings(req: Request, res: Response): Promise<void> {
  const excludeUserIds = await resolveBlockedUserIds(req);
  const rows = await findFeaturedListings(new Date(), excludeUserIds);
  res.json(rows.map(r => formatListing(r.listing, r.seller, r.dealer)));
}

/** GET /listings/recent */
export async function handleGetRecentListings(req: Request, res: Response): Promise<void> {
  const limit = parseIntQuery(req.query.limit as string, 12, 1, 50);
  const excludeUserIds = await resolveBlockedUserIds(req);
  const rows  = await findRecentListings(limit, excludeUserIds);
  res.json(rows.map(r => formatListing(r.listing, r.seller, r.dealer)));
}

/** GET /listings/summary */
export async function handleGetListingsSummary(_req: Request, res: Response): Promise<void> {
  res.json(await getListingsSummary());
}

/** GET /listings/makes */
export async function handleGetMakes(req: Request, res: Response): Promise<void> {
  res.json(await findDistinctMakes(req.query.vehicleType as string | undefined));
}

/** GET /listings/models */
export async function handleGetModels(req: Request, res: Response): Promise<void> {
  const make        = req.query.make        as string | undefined;
  const vehicleType = req.query.vehicleType as string | undefined;
  res.json(await findDistinctModels(make, vehicleType));
}

/** GET /listings/batch?ids=1,2,3 — fetch up to 20 listings by ID */
export async function handleBatchListings(req: Request, res: Response): Promise<void> {
  const raw = String(req.query.ids ?? "");
  const ids = raw.split(",").map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n > 0).slice(0, 20);
  if (ids.length === 0) { res.json([]); return; }
  const rows = await db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(inArray(listingsTable.id, ids));
  // Preserve requested order
  const map = new Map(rows.map(r => [r.listing.id, r]));
  const ordered = ids.map(id => map.get(id)).filter((r): r is NonNullable<typeof r> => r != null);
  res.json(ordered.map(r => formatListing(r.listing, r.seller, r.dealer)));
}

/** GET /listings */
export async function handleBrowseListings(req: Request, res: Response): Promise<void> {
  const q     = req.query;
  const page  = parseIntQuery(q.page  as string, 1,   1);
  const limit = parseIntQuery(q.limit as string, 20,  1, 100);
  const sort: ListingSortKey =
    q.sort === "price_asc"   ? "price_asc"  :
    q.sort === "price_desc"  ? "price_desc" :
    q.sort === "mileage_asc" ? "mileage_asc":
    q.sort === "views"       ? "views"      : "newest";

  // Use parseIntQuery/parseIntParam for all numeric filters — handles
  // Express 5's string|string[] type and guards against NaN propagation.
  const minPrice = q.minPrice ? parseIntQuery(q.minPrice as string, 0, 0) || undefined : undefined;
  const maxPrice = q.maxPrice ? parseIntQuery(q.maxPrice as string, 0, 0) || undefined : undefined;
  const minYear  = q.minYear  ? parseIntQuery(q.minYear  as string, 0, 0) || undefined : undefined;
  const maxYear  = q.maxYear  ? parseIntQuery(q.maxYear  as string, 0, 0) || undefined : undefined;
  const dealerId     = q.dealerId  ? parseIntParam(q.dealerId  as string) ?? undefined : undefined;
  const sellerId     = q.sellerId  ? parseIntParam(q.sellerId  as string) ?? undefined : undefined;
  const maxMileage   = q.maxMileage ? parseIntQuery(q.maxMileage as string, 0, 0) || undefined : undefined;
  const transmission = q.transmission ? (q.transmission as string) : undefined;
  const color        = q.color        ? (q.color        as string) : undefined;
  const firstOwner  = q.firstOwner  === 'true' ? true : undefined;
  const hasWarranty = q.hasWarranty === 'true' ? true : undefined;
  const doors       = q.doors       ? parseIntQuery(q.doors as string, 2, 5) || undefined : undefined;
  const bodyType    = q.bodyType    ? (q.bodyType    as string) : undefined;
  const listingType = q.listingType ? (q.listingType as string) : undefined;
  // Amenity filter: comma-separated string "gps,insurance" or repeated ?amenities[]=gps&amenities[]=insurance
  const amenitiesRaw = q.amenities
    ? (Array.isArray(q.amenities) ? (q.amenities as string[]).join(',') : (q.amenities as string))
    : '';
  const amenities = amenitiesRaw
    ? amenitiesRaw.split(',').map(s => s.trim()).filter(s => /^[a-z_]+$/.test(s))
    : undefined;

  const excludeUserIds = await resolveBlockedUserIds(req);

  const { items, total } = await browseListings(
    {
      vehicleType: q.vehicleType as string | undefined,
      make:        q.make        as string | undefined,
      model:       q.model       as string | undefined,
      minPrice,
      maxPrice,
      minYear,
      maxYear,
      condition:   q.condition   as string | undefined,
      fuelType:    q.fuelType    as string | undefined,
      location:    q.location    as string | undefined,
      dealerId,
      sellerId,
      maxMileage,
      transmission,
      color,
      firstOwner,
      hasWarranty,
      doors,
      bodyType,
      listingType,
      amenities,
      search:      q.q           as string | undefined,
    },
    sort,
    page,
    limit,
    excludeUserIds,
  );

  res.json({ items: items.map(r => formatListing(r.listing, r.seller, r.dealer)), total, page, limit });
}

/** GET /listings/:listingId — accepts numeric ID or SEO slug */
export async function handleGetListing(req: Request, res: Response): Promise<void> {
  const param = String(req.params.listingId ?? "");
  const numericId = parseIntParam(param);

  let row: Awaited<ReturnType<typeof findListingById>>;
  if (numericId !== null) {
    row = await findListingById(numericId);
  } else {
    // param is a slug string
    row = await findListingBySlug(param);
  }

  if (!row) { res.status(404).json({ error: "Listing not found" }); return; }

  res.json({ ...formatListing(row.listing, row.seller, row.dealer, (row as any).inspection), savedCount: (row as any).savedCount ?? 0 });
}

// ── Authenticated reads ───────────────────────────────────────────────────────

/** Valid status filter values accepted by the "my listings" endpoint. */
const VALID_MY_LISTING_STATUSES = new Set(["all", "pending", "live", "rejected", "sold", "expired"]);

/** GET /listings/my */
export async function handleGetMyListings(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  const rawStatus = String(req.query.status ?? "all");
  // Whitelist the status value — passing an arbitrary string to the repository
  // would generate an invalid PostgreSQL enum literal and throw a DB error.
  const status = VALID_MY_LISTING_STATUSES.has(rawStatus) ? rawStatus : "all";
  const page   = parseIntQuery(req.query.page  as string, 1,  1);
  const limit  = parseIntQuery(req.query.limit as string, 20, 1, 50);

  const { items, total } = await findMyListings(user.id, status, page, limit);
  res.json({ items, total, page, limit });
}

/** GET /listings/saved */
export async function handleGetSavedListings(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  const rows     = await findSavedListings(user.id);
  res.json(
    rows.map(r => ({
      id:        r.saved.id,
      listingId: r.saved.listingId,
      createdAt: r.saved.createdAt,
      folder:    r.saved.folder ?? null,
      listing:   r.listing,
    })),
  );
}

/** PATCH /listings/:listingId/save/folder */
export async function handleUpdateSaveFolder(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }
  const { user } = req as AuthenticatedRequest;
  const { folder } = req.body as { folder?: string | null };
  await updateSavedListingFolder(user.id, id, folder ?? null);
  res.json({ ok: true });
}

/** GET /listings/broadcast */
export async function handleGetBroadcastListings(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  const page     = parseIntQuery(req.query.page  as string, 1,  1);
  const limit    = parseIntQuery(req.query.limit as string, 20, 1, 50);

  // SELECT only the id — this is the only field used below.
  const [dealer] = await db
    .select({ id: dealersTable.id })
    .from(dealersTable)
    .where(and(eq(dealersTable.userId, user.id), eq(dealersTable.status, "approved")))
    .limit(1);

  if (!dealer) {
    res.status(403).json({ error: "Only approved dealers can view broadcast listings" });
    return;
  }

  const { items, total } = await findBroadcastListings(page, limit);
  const allOffers         = await findOffersByListingIds(items.map(l => l.id));

  // BEFORE: allOffers.filter() + allOffers.find() inside a map() = O(items × offers).
  // AFTER:  build a Map once O(offers), then lookup O(1) per item.
  const offersByListing = new Map<number, typeof allOffers[number][]>();
  for (const offer of allOffers) {
    const bucket = offersByListing.get(offer.listingId) ?? [];
    bucket.push(offer);
    offersByListing.set(offer.listingId, bucket);
  }

  const enriched = items.map(l => {
    const bucket = offersByListing.get(l.id) ?? [];
    return {
      ...l,
      offerCount: bucket.length,
      myOffer:    bucket.find(o => o.dealerId === dealer.id) ?? null,
    };
  });

  res.json({ items: enriched, total, page, limit });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

/** POST /listings/:listingId/duplicate */
export async function handleDuplicateListing(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const { user } = req as AuthenticatedRequest;

  const originalListing = await findListingById(id);
  if (!originalListing) { res.status(404).json({ error: "Listing not found" }); return; }
  // findListingById returns a wrapper { listing, seller, dealer, ... } — the row itself is .listing
  const originalRow = originalListing.listing;
  if (originalRow.userId !== user.id && user.role !== "admin") {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  // Strip lifecycle/system columns; copy vehicle/content fields only
  const {
    id: _id, createdAt: _c, views: _v, status: _s, expiresAt: _e,
    featuredUntil: _fu, isFeatured: _if, isTopCategory: _itc,
    rejectionReason: _rr, originalPrice: _op, priceReductionUsed: _pru,
    expiryWarningSent: _ew, availabilityCheckSentAt: _ac, managedByAdminId: _ma,
    ...copyFields
  } = originalRow as any;

  const duplicate = await createNewListing(
    { ...copyFields, userId: user.id },
    req.log,
  );
  res.status(201).json(formatListing(duplicate));
}

/** POST /listings */
export async function handleCreateListing(req: Request, res: Response): Promise<void> {
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { user } = req as AuthenticatedRequest;

  // Task #44 — Prevent silent failures when a seller has no phone number.
  // A seller without a phone number cannot receive SMS/WhatsApp notifications
  // (offer alerts, availability checks, boost confirmations, etc.).  Reject
  // listing creation early with a clear error so the seller is prompted to add
  // their number before submitting, rather than silently missing every alert.
  if (!user.phone) {
    res.status(422).json({
      error:
        "Votre numéro de téléphone est requis pour publier une annonce. " +
        "Ajoutez-le dans votre profil avant de continuer.",
      code: "PHONE_REQUIRED",
    });
    return;
  }

  // Enforce seller tier quota: count active listings (live + pending)
  {
    const [userRow] = await db
      .select({ sellerTier: usersTable.sellerTier })
      .from(usersTable)
      .where(eq(usersTable.id, user.id))
      .limit(1);

    const tierConfig = getTierConfig((userRow as any)?.sellerTier ?? "free");

    const [{ cnt }] = await db
      .select({ cnt: count() })
      .from(listingsTable)
      .where(
        and(
          eq(listingsTable.userId, user.id),
          sql`${listingsTable.status} IN ('live', 'pending')`,
        ),
      );

    if (Number(cnt) >= tierConfig.maxActiveListings) {
      res.status(403).json({
        error: "Limite d'annonces atteinte. Passez au plan supérieur.",
        code: "QUOTA_EXCEEDED",
        tier: (userRow as any)?.sellerTier ?? "free",
        maxActiveListings: tierConfig.maxActiveListings,
        currentActiveListings: Number(cnt),
      });
      return;
    }
  }

  const listing  = await createNewListing(
    {
      ...parsed.data,
      userId:              user.id,
      wantsManagedService: req.body?.wantsManagedService === true,
      ...(req.body?.vin ? { vin: String(req.body.vin).toUpperCase().slice(0, 17) } : {}),
    },
    req.log,
  );
  res.status(201).json(formatListing(listing));

  // Fire-and-forget: notify dealer followers when a new listing is published
  if (listing.dealerId) {
    const dealerId = listing.dealerId;
    void (async () => {
      try {
        const followers = await db
          .select({ userId: dealerFollowersTable.userId })
          .from(dealerFollowersTable)
          .where(eq(dealerFollowersTable.dealerId, dealerId));
        if (!followers.length) return;

        // Fetch dealer name for the notification message
        const [dealerRow] = await db
          .select({ name: dealersTable.name })
          .from(dealersTable)
          .where(eq(dealersTable.id, dealerId))
          .limit(1);
        const dealerName = dealerRow?.name ?? "Un concessionnaire";

        await Promise.allSettled(
          followers.map(f =>
            createNotification({
              userId: f.userId,
              type: "listing_approved", // generic status/activity type
              title: "Nouvelle annonce",
              body: `${dealerName} a publié une nouvelle annonce : "${listing.title ?? "Sans titre"}".`,
              url: `/listings/${listing.id}`,
            }),
          ),
        );
      } catch { /* non-fatal */ }
    })();
  }
}

/** PATCH /listings/:listingId */
export async function handleUpdateListing(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = UpdateListingBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  if (parsed.data.price !== undefined && parsed.data.price <= 0) {
    res.status(400).json({ error: "price must be greater than 0" }); return;
  }

  const { user } = req as AuthenticatedRequest;

  try {
    const updated = await editListing(id, user.id, user.role === "admin", parsed.data as any, req.log);
    if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
    res.json(formatListing(updated));
  } catch (err: unknown) {
    const e = err as { message: string; status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
}

/** DELETE /listings/:listingId */
export async function handleDeleteListing(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const { user } = req as AuthenticatedRequest;

  try {
    const result = await removeListingById(id, user.id, user.role === "admin");
    if (!result) { res.status(404).json({ error: "Listing not found" }); return; }
    res.json({ success: true });
  } catch (err: unknown) {
    const e = err as { message: string; status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
}

/** POST /listings/:listingId/sold */
export async function handleMarkSold(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const { user } = req as AuthenticatedRequest;

  const rawSoldPrice = (req.body ?? {}).soldPrice;
  let soldPrice: number | undefined = undefined;
  if (rawSoldPrice !== undefined && rawSoldPrice !== null && rawSoldPrice !== "") {
    const n = Number(rawSoldPrice);
    if (!Number.isFinite(n) || n <= 0 || n > 10_000_000_000) { res.status(400).json({ error: "Invalid soldPrice" }); return; }
    soldPrice = Math.round(n);
  }

  const body = req.body ?? {};
  const optStr = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const buyer = {
    name: optStr(body.buyerName, 200),
    phone: optStr(body.buyerPhone, 30),
    idType: optStr(body.buyerIdType, 40),
    idNumber: optStr(body.buyerIdNumber, 60),
  };

  try {
    const updated = await markListingSold(id, user.id, soldPrice, { buyer });
    if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
    res.json(formatListing(updated));
  } catch (err: unknown) {
    const e = err as { message: string; status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
}

/** POST /listings/:listingId/renew */
export async function handleRenewListing(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = RenewListingBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { user } = req as AuthenticatedRequest;

  try {
    const updated = await renewListing(
      id, user.id, user.role === "admin",
      parsed.data.durationDays, parsed.data.newPrice,
    );
    if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
    res.json(formatListing(updated));
  } catch (err: unknown) {
    const e = err as { message: string; status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
}

/** POST /listings/:listingId/offer */
export async function handleSetOffer(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = SetListingOfferBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { user } = req as AuthenticatedRequest;

  try {
    const updated = await setListingOffer(id, user.id, user.role === "admin", parsed.data.newPrice);
    if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
    res.json(formatListing(updated));
  } catch (err: unknown) {
    const e = err as { message: string; status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
}

/** POST /listings/:listingId/images */
export async function handleAddImage(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = AddListingImageBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { user } = req as AuthenticatedRequest;

  try {
    const updated = await addListingImage(id, user.id, user.role === "admin", parsed.data.imageUrl);
    if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
    res.json(formatListing(updated));
  } catch (err: unknown) {
    const e = err as { message: string; status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
}

/** PUT /listings/:listingId/save */
export async function handleSaveListing(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }
  const saverId = (req as AuthenticatedRequest).user.id;
  await saveListingForUser(saverId, id);
  res.json({ saved: true });

  // Fire-and-forget: notify listing owner that someone saved their listing
  void (async () => {
    try {
      const row = await db
        .select({ listing: listingsTable })
        .from(listingsTable)
        .where(eq(listingsTable.id, id))
        .limit(1);
      if (!row.length) return;
      const listing = row[0].listing;
      // Determine owner user ID (direct seller or dealer's user)
      let ownerId: number | null = listing.userId ?? null;
      if (!ownerId && listing.dealerId) {
        const [dealer] = await db
          .select({ userId: dealersTable.userId })
          .from(dealersTable)
          .where(eq(dealersTable.id, listing.dealerId))
          .limit(1);
        ownerId = dealer?.userId ?? null;
      }
      // Only notify if owner is different from saver
      if (!ownerId || ownerId === saverId) return;
      await createNotification({
        userId: ownerId,
        type: "listing_approved", // generic activity type — no dedicated "save" type exists
        title: "Votre annonce intéresse quelqu'un",
        body: `Un utilisateur a sauvegardé votre annonce "${listing.title ?? "Sans titre"}".`,
        url: `/listings/${id}`,
      });
    } catch { /* non-fatal */ }
  })();
}

/** DELETE /listings/:listingId/save */
export async function handleUnsaveListing(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }
  await unsaveListingForUser((req as AuthenticatedRequest).user.id, id);
  res.json({ saved: false });
}

/** POST /listings/:listingId/confirm-available */
export async function handleConfirmAvailable(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const { user } = req as AuthenticatedRequest;
  const updated  = await confirmAvailability(id, user.id);
  if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }

  req.log.info({ listingId: id, userId: user.id }, "Listing availability confirmed by seller");
  res.json({ ok: true });
}

/** POST /listings/:listingId/view */
export async function handleRecordView(req: Request, res: Response): Promise<void> {
  const id = parseIntParam(req.params.listingId);
  if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }

  // Skip counting the seller's own view
  const authUser = (req as any).user as { id: number } | undefined;
  if (authUser) {
    const row = await findListingById(id);
    if (row && row.listing.userId === authUser.id) {
      res.json({ success: true }); return;
    }
  }

  await recordView(id);
  res.json({ success: true });
}
