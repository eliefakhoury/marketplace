/**
 * @module repositories/listing
 *
 * Data-access layer for `listingsTable` and its related join tables.
 *
 * All functions execute raw Drizzle queries and return plain database rows.
 * Business logic (expiry calculation, ownership checks, storage cleanup) lives
 * in `services/listing.service.ts`.
 */
import { eq, and, desc, asc, sql, like, gte, lte, count, isNotNull, isNull, notInArray } from "drizzle-orm";
import {
  db,
  listingsTable,
  usersTable,
  dealersTable,
  savedListingsTable,
  dealerOffersTable,
  listingFeesTable,
  inspectionBookingsTable,
  conversationsTable,
  listingDailyViewsTable,
} from "@workspace/db";

/** Shape returned by queries that join listing + seller + dealer. */
export interface ListingWithRelations {
  listing:  typeof listingsTable.$inferSelect;
  seller:   typeof usersTable.$inferSelect | null;
  dealer:   typeof dealersTable.$inferSelect | null;
}

/** Valid sort keys accepted by the browse endpoint. */
export type ListingSortKey = "price_asc" | "price_desc" | "mileage_asc" | "newest" | "views";

/** Filter parameters for the main listings browse query. */
export interface ListingFilters {
  vehicleType?:  string;
  make?:         string;
  model?:        string;
  minPrice?:     number;
  maxPrice?:     number;
  minYear?:      number;
  maxYear?:      number;
  condition?:    string;
  fuelType?:     string;
  location?:     string;
  dealerId?:     number;
  /** Free-text search across title, make, and model */
  search?:       string;
  /** Filter by seller (private user) id */
  sellerId?:     number;
  /** Maximum mileage (km) */
  maxMileage?:   number;
  /** Boîte de vitesses: manual | automatic */
  transmission?: string;
  /** Couleur extérieure */
  color?:        string;
  /** Première main uniquement */
  firstOwner?:   boolean;
  /** Sous garantie uniquement */
  hasWarranty?:  boolean;
  /** Nombre de portes (2, 3, 4, 5) */
  doors?:        number;
  /** Type de carrosserie (berline, suv, hatchback, break, cabriolet, coupe, monospace, pick-up, utilitaire) */
  bodyType?:     string;
  /** Rental amenity keys that must all appear in rental_amenities JSON (e.g. ["gps","insurance"]) */
  amenities?: string[];
  /** Type d'annonce: 'sale' | 'rental' | 'both' */
  listingType?:  string;
}

// ── Public / unauthenticated reads ────────────────────────────────────────────

/** Returns all listing-fee tiers, ordered by duration ascending. */
export async function findListingFees() {
  return db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
}

/**
 * Returns up to 10 boosted (featured) live listings, most recent first.
 * Used on the marketplace homepage.
 */
export async function findFeaturedListings(now: Date, excludeUserIds?: number[]): Promise<ListingWithRelations[]> {
  const conditions = [
    eq(listingsTable.status,     "live"),
    eq(listingsTable.isFeatured, true),
    gte(listingsTable.featuredUntil, now),
    ...(excludeUserIds && excludeUserIds.length > 0
      ? [notInArray(listingsTable.userId, excludeUserIds)]
      : []),
  ];
  return db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable,  eq(listingsTable.userId,   usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(and(...(conditions as [typeof conditions[0], ...typeof conditions])))
    .orderBy(desc(listingsTable.createdAt))
    .limit(10);
}

/** Returns the most recently created live listings. */
export async function findRecentListings(limit: number, excludeUserIds?: number[]): Promise<ListingWithRelations[]> {
  const conditions = [
    eq(listingsTable.status, "live"),
    ...(excludeUserIds && excludeUserIds.length > 0
      ? [notInArray(listingsTable.userId, excludeUserIds)]
      : []),
  ];
  return db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable,  eq(listingsTable.userId,   usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(and(...(conditions as [typeof conditions[0], ...typeof conditions])))
    .orderBy(desc(listingsTable.createdAt))
    .limit(limit);
}

/** Aggregate counts used by the homepage summary widget. */
export async function getListingsSummary() {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [total, byType, topMakes, recent] = await Promise.all([
    db.select({ count: count() }).from(listingsTable).where(eq(listingsTable.status, "live")),
    db
      .select({ type: listingsTable.vehicleType, count: count() })
      .from(listingsTable)
      .where(eq(listingsTable.status, "live"))
      .groupBy(listingsTable.vehicleType),
    db
      .select({ make: listingsTable.make, count: count() })
      .from(listingsTable)
      .where(eq(listingsTable.status, "live"))
      .groupBy(listingsTable.make)
      .orderBy(desc(count()))
      .limit(10),
    db
      .select({ count: count() })
      .from(listingsTable)
      .where(and(eq(listingsTable.status, "live"), gte(listingsTable.createdAt, yesterday))),
  ]);

  return {
    totalListings: Number(total[0].count),
    byType:        byType.map(r => ({ type: r.type, count: Number(r.count) })),
    topMakes:      topMakes.map(r => ({ make: r.make, count: Number(r.count) })),
    recentCount:   Number(recent[0].count),
  };
}

/** Returns distinct makes from live listings, optionally filtered by vehicle type. */
export async function findDistinctMakes(vehicleType?: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ make: listingsTable.make })
    .from(listingsTable)
    .where(
      vehicleType
        ? and(
            eq(listingsTable.status, "live"),
            eq(listingsTable.vehicleType, vehicleType as "car" | "van" | "motorbike" | "ev"),
          )
        : eq(listingsTable.status, "live"),
    )
    .orderBy(asc(listingsTable.make));
  return rows.map(r => r.make);
}

/** Returns distinct models from live listings, optionally filtered by make and/or vehicle type. */
export async function findDistinctModels(make?: string, vehicleType?: string): Promise<string[]> {
  const conditions: any[] = [eq(listingsTable.status, "live")];
  if (make) conditions.push(like(listingsTable.make, `%${make}%`));
  if (vehicleType) conditions.push(eq(listingsTable.vehicleType, vehicleType as "car" | "van" | "motorbike" | "ev"));
  const rows = await db
    .selectDistinct({ model: listingsTable.model })
    .from(listingsTable)
    .where(and(...conditions))
    .orderBy(asc(listingsTable.model));
  return rows.map(r => r.model).filter(Boolean);
}

/**
 * Paginated browse query with optional filters and sorting.
 * Returns both the matching page and the total un-paginated count.
 */
export async function browseListings(
  filters:         ListingFilters,
  sort:            ListingSortKey,
  page:            number,
  limit:           number,
  excludeUserIds?: number[],
): Promise<{ items: ListingWithRelations[]; total: number }> {
  const offset = (page - 1) * limit;

  const conditions = [
    eq(listingsTable.status, "live"),
    filters.vehicleType
      ? eq(listingsTable.vehicleType, filters.vehicleType as "car" | "van" | "motorbike" | "ev")
      : undefined,
    filters.make     ? eq(listingsTable.make, filters.make)             : undefined,
    filters.model    ? like(listingsTable.model, `%${filters.model}%`)  : undefined,
    filters.minPrice ? gte(listingsTable.price, filters.minPrice)        : undefined,
    filters.maxPrice ? lte(listingsTable.price, filters.maxPrice)        : undefined,
    filters.minYear  ? gte(listingsTable.year, filters.minYear)          : undefined,
    filters.maxYear  ? lte(listingsTable.year, filters.maxYear)          : undefined,
    filters.condition
      ? eq(listingsTable.condition, filters.condition as "new" | "used")
      : undefined,
    filters.fuelType
      ? eq(listingsTable.fuelType, filters.fuelType as "essence" | "diesel" | "hybride" | "gpl" | "autre")
      : undefined,
    filters.location ? like(listingsTable.location, `%${filters.location}%`) : undefined,
    filters.dealerId  ? eq(listingsTable.dealerId, filters.dealerId)           : undefined,
    filters.sellerId     ? eq(listingsTable.userId,    filters.sellerId)             : undefined,
    filters.maxMileage   ? lte(listingsTable.mileage,  filters.maxMileage)           : undefined,
    filters.transmission ? eq(listingsTable.transmission, filters.transmission)            : undefined,
    filters.color        ? eq(listingsTable.color,        filters.color)                   : undefined,
    filters.firstOwner   ? eq(listingsTable.firstOwner,   true)                            : undefined,
    filters.hasWarranty  ? eq(listingsTable.hasWarranty,  true)                            : undefined,
    filters.doors        ? eq(listingsTable.doors,        filters.doors)                   : undefined,
    filters.bodyType     ? eq(listingsTable.bodyType,     filters.bodyType)                : undefined,
    filters.listingType  ? eq(listingsTable.listingType, filters.listingType)                : undefined,
    // Rental amenity containment — each selected amenity must appear in the JSON array string
    ...(filters.amenities && filters.amenities.length > 0
      ? filters.amenities.map(am => sql`${listingsTable.rentalAmenities} LIKE ${'%"' + am + '"%'}`)
      : []),
    filters.search
      ? sql`(${listingsTable.title} ILIKE ${'%' + filters.search + '%'} OR ${listingsTable.make} ILIKE ${'%' + filters.search + '%'} OR ${listingsTable.model} ILIKE ${'%' + filters.search + '%'})`
      : undefined,
    excludeUserIds && excludeUserIds.length > 0
      ? notInArray(listingsTable.userId, excludeUserIds)
      : undefined,
  ].filter((c): c is NonNullable<typeof c> => c != null);

  const where = conditions.length ? and(...(conditions as [typeof conditions[0], ...typeof conditions])) : undefined;

  const orderBy =
    sort === "price_asc"   ? asc(listingsTable.price)   :
    sort === "price_desc"  ? desc(listingsTable.price)  :
    sort === "mileage_asc" ? asc(listingsTable.mileage) :
    sort === "views"       ? desc(listingsTable.views)  :
    desc(listingsTable.createdAt);

  const [items, [{ total }]] = await Promise.all([
    db
      .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
      .from(listingsTable)
      .leftJoin(usersTable,  eq(listingsTable.userId,   usersTable.id))
      .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
      .where(where)
      .orderBy(orderBy)
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(listingsTable).where(where),
  ]);

  return { items, total: Number(total) };
}

// ── Authenticated reads ───────────────────────────────────────────────────────

/** Returns a single listing by ID with joined seller + dealer. Returns `undefined` when not found. */
export async function findListingById(id: number): Promise<ListingWithRelations | undefined> {
  const [row] = await db
    .select({
      listing: listingsTable,
      seller: usersTable,
      dealer: dealersTable,
      savedCount: sql<number>`(SELECT COUNT(*)::int FROM ${savedListingsTable} WHERE ${savedListingsTable.listingId} = ${listingsTable.id})`,
    })
    .from(listingsTable)
    .leftJoin(usersTable,  eq(listingsTable.userId,   usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(eq(listingsTable.id, id))
    .limit(1);
  if (!row) return undefined;

  // Attach the most recent completed inspection booking so the detail page can show results
  const [inspection] = await db
    .select({
      completedAt:     inspectionBookingsTable.completedAt,
      checklistJson:   inspectionBookingsTable.checklistJson,
      scannerResultUrl: inspectionBookingsTable.scannerResultUrl,
      inspectorNotes:  inspectionBookingsTable.inspectorNotes,
      inspectorName:   inspectionBookingsTable.inspectorName,
    })
    .from(inspectionBookingsTable)
    .where(and(
      eq(inspectionBookingsTable.listingId, id),
      eq(inspectionBookingsTable.status, "completed"),
    ))
    .orderBy(desc(inspectionBookingsTable.completedAt))
    .limit(1);

  return { ...row, inspection: inspection ?? null } as ListingWithRelations & { inspection: typeof inspection | null };
}

/** Returns a single listing by slug with joined seller + dealer. Returns `undefined` when not found. */
export async function findListingBySlug(slug: string): Promise<ListingWithRelations | undefined> {
  const [row] = await db
    .select({
      listing: listingsTable,
      seller: usersTable,
      dealer: dealersTable,
      savedCount: sql<number>`(SELECT COUNT(*)::int FROM ${savedListingsTable} WHERE ${savedListingsTable.listingId} = ${listingsTable.id})`,
    })
    .from(listingsTable)
    .leftJoin(usersTable,  eq(listingsTable.userId,   usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(eq(listingsTable.slug, slug))
    .limit(1);
  if (!row) return undefined;

  // Attach most recent completed inspection
  const [inspection] = await db
    .select({
      completedAt:      inspectionBookingsTable.completedAt,
      checklistJson:    inspectionBookingsTable.checklistJson,
      scannerResultUrl: inspectionBookingsTable.scannerResultUrl,
      inspectorNotes:   inspectionBookingsTable.inspectorNotes,
      inspectorName:    inspectionBookingsTable.inspectorName,
    })
    .from(inspectionBookingsTable)
    .where(and(
      eq(inspectionBookingsTable.listingId, row.listing.id),
      eq(inspectionBookingsTable.status, "completed"),
    ))
    .orderBy(desc(inspectionBookingsTable.completedAt))
    .limit(1);

  return { ...row, inspection: inspection ?? null } as ListingWithRelations & { inspection: typeof inspection | null };
}

/** Returns a single raw listing row without joins.  Used for ownership checks. */
export async function findListingRawById(
  id: number,
): Promise<typeof listingsTable.$inferSelect | undefined> {
  const [row] = await db
    .select()
    .from(listingsTable)
    .where(eq(listingsTable.id, id))
    .limit(1);
  return row;
}

/** Paginated list of the authenticated user's own listings, with optional status filter. */
export async function findMyListings(
  userId: number,
  status: string,
  page:   number,
  limit:  number,
) {
  const offset       = (page - 1) * limit;
  const statusFilter =
    status !== "all"
      ? eq(listingsTable.status, status as "pending" | "live" | "rejected")
      : undefined;
  // Personal space only: dealership inventory is managed in the pro dashboard,
  // so "Mes annonces" must exclude listings attached to a dealer.
  const where = and(
    eq(listingsTable.userId, userId),
    isNull(listingsTable.dealerId),
    statusFilter,
  );

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        listing: listingsTable,
        savedCount: sql<number>`(SELECT COUNT(*)::int FROM ${savedListingsTable} WHERE ${savedListingsTable.listingId} = ${listingsTable.id})`,
        conversationCount: sql<number>`(SELECT COUNT(*)::int FROM ${conversationsTable} WHERE ${conversationsTable.listingId} = ${listingsTable.id})`,
      })
      .from(listingsTable)
      .where(where)
      .orderBy(desc(listingsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(listingsTable).where(where),
  ]);

  // Flatten each row so callers get a normal listing object with savedCount and conversationCount fields appended
  const items = rows.map(r => ({ ...r.listing, savedCount: r.savedCount, conversationCount: r.conversationCount }));

  return { items, total: Number(total) };
}

/** Returns all saved-listing records for a user, joined with the listing row, newest first. */
export async function findSavedListings(userId: number) {
  return db
    .select({ saved: savedListingsTable, listing: listingsTable })
    .from(savedListingsTable)
    .innerJoin(listingsTable, eq(savedListingsTable.listingId, listingsTable.id))
    .where(eq(savedListingsTable.userId, userId))
    .orderBy(desc(savedListingsTable.createdAt));
}

// ── Writes ────────────────────────────────────────────────────────────────────

/** Inserts a new listing row and returns the persisted record. */
export async function createListing(
  values: typeof listingsTable.$inferInsert,
): Promise<typeof listingsTable.$inferSelect> {
  const [listing] = await db.insert(listingsTable).values(values).returning();
  return listing;
}

/** Partially updates a listing row and returns the updated record. */
export async function updateListing(
  id:     number,
  fields: Partial<typeof listingsTable.$inferInsert>,
): Promise<typeof listingsTable.$inferSelect> {
  const [updated] = await db
    .update(listingsTable)
    .set(fields)
    .where(eq(listingsTable.id, id))
    .returning();
  return updated;
}

/** Hard-deletes a listing by ID. */
export async function deleteListing(id: number): Promise<void> {
  await db.delete(listingsTable).where(eq(listingsTable.id, id));
}

/** Atomically increments the view counter by 1 (fire-and-forget safe). */
export async function incrementListingViews(id: number): Promise<void> {
  await db
    .update(listingsTable)
    .set({ views: sql`${listingsTable.views} + 1` })
    .where(eq(listingsTable.id, id));

  // Also upsert daily view tracking
  await db.execute(
    sql`INSERT INTO listing_daily_views (listing_id, date, views)
        VALUES (${id}, CURRENT_DATE, 1)
        ON CONFLICT (listing_id, date)
        DO UPDATE SET views = listing_daily_views.views + 1`,
  );
}

/**
 * Returns the IDs of all users who have saved a specific listing.
 * Used to fan out price-drop notifications to the correct audience.
 */
export async function findSaverUserIds(listingId: number): Promise<number[]> {
  const rows = await db
    .select({ userId: savedListingsTable.userId })
    .from(savedListingsTable)
    .where(eq(savedListingsTable.listingId, listingId));
  return rows.map(r => r.userId);
}

/** Upserts a saved-listing record.  Silently ignores duplicate saves. */
export async function saveListing(userId: number, listingId: number): Promise<void> {
  await db
    .insert(savedListingsTable)
    .values({ userId, listingId })
    .onConflictDoNothing();
}

/** Removes a saved-listing record. */
export async function unsaveListing(userId: number, listingId: number): Promise<void> {
  await db
    .delete(savedListingsTable)
    .where(
      and(
        eq(savedListingsTable.userId,    userId),
        eq(savedListingsTable.listingId, listingId),
      ),
    );
}

/** Updates the folder for an existing saved-listing record. */
export async function updateSavedListingFolder(
  userId:    number,
  listingId: number,
  folder:    string | null,
): Promise<void> {
  await db
    .update(savedListingsTable)
    .set({ folder })
    .where(
      and(
        eq(savedListingsTable.userId,    userId),
        eq(savedListingsTable.listingId, listingId),
      ),
    );
}

// ── Dealer broadcast ──────────────────────────────────────────────────────────

/**
 * Returns paginated listings that have a `dealerRadiusKm` set (broadcast pool).
 */
export async function findBroadcastListings(page: number, limit: number) {
  const offset = (page - 1) * limit;
  const where  = isNotNull(listingsTable.dealerRadiusKm);

  const [items, [{ total }]] = await Promise.all([
    db
      .select()
      .from(listingsTable)
      .where(where)
      .orderBy(desc(listingsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(listingsTable).where(where),
  ]);

  return { items, total: Number(total) };
}

/** Returns all dealer offers for a given set of listing IDs. */
export async function findOffersByListingIds(
  listingIds: number[],
): Promise<typeof dealerOffersTable.$inferSelect[]> {
  if (listingIds.length === 0) return [];
  return db
    .select()
    .from(dealerOffersTable)
    .where(
      listingIds.length === 1
        ? eq(dealerOffersTable.listingId, listingIds[0])
        : sql`${dealerOffersTable.listingId} = ANY(ARRAY[${sql.join(
            listingIds.map(id => sql`${id}`),
            sql`, `,
          )}]::int[])`,
    );
}
