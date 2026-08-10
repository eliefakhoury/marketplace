/**
 * @module repositories/dealer
 *
 * Data-access layer for dealer-related tables.
 * Pure Drizzle queries only — no HTTP, no business logic.
 */
import { eq, and, desc, count, avg, sum } from "drizzle-orm";
import {
  db,
  dealersTable,
  listingsTable,
  usersTable,
  dealerReviewsTable,
} from "@workspace/db";

// ── Reads ──────────────────────────────────────────────────────────────────────

/** Returns a single dealer by primary key.  Returns `undefined` when not found. */
export async function findDealerById(
  id: number,
): Promise<typeof dealersTable.$inferSelect | undefined> {
  const [dealer] = await db
    .select()
    .from(dealersTable)
    .where(eq(dealersTable.id, id))
    .limit(1);
  return dealer;
}

/** Returns the dealer associated with a specific user account.  Returns `undefined` when not found. */
export async function findDealerByUserId(
  userId: number,
): Promise<typeof dealersTable.$inferSelect | undefined> {
  const [dealer] = await db
    .select()
    .from(dealersTable)
    .where(eq(dealersTable.userId, userId))
    .limit(1);
  return dealer;
}

/** Paginated list of approved dealers, optionally filtered by city. */
export async function findApprovedDealers(
  page:      number,
  limit:     number,
  location?: string,
) {
  const offset = (page - 1) * limit;
  const where  = location
    ? and(eq(dealersTable.status, "approved"), eq(dealersTable.city, location))
    : eq(dealersTable.status, "approved");

  const [dealers, [{ total }]] = await Promise.all([
    db
      .select()
      .from(dealersTable)
      .where(where)
      .orderBy(desc(dealersTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(dealersTable).where(where),
  ]);

  return { dealers, total: Number(total) };
}

/** Returns up to 6 featured and approved dealers for the homepage. */
export async function findFeaturedDealers() {
  return db
    .select()
    .from(dealersTable)
    .where(and(eq(dealersTable.status, "approved"), eq(dealersTable.isFeatured, true)))
    .orderBy(desc(dealersTable.createdAt))
    .limit(6);
}

/** Counts the total live listings for a dealer. */
export async function getDealerListingCount(dealerId: number): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(listingsTable)
    .where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live")));
  return Number(total);
}

/**
 * Computes aggregate rating stats for a dealer.
 * `avgRating` is `null` when the dealer has no reviews.
 */
export async function getDealerRating(
  dealerId: number,
): Promise<{ avgRating: number | null; reviewCount: number }> {
  const [row] = await db
    .select({ avgRating: avg(dealerReviewsTable.rating), reviewCount: count() })
    .from(dealerReviewsTable)
    .where(eq(dealerReviewsTable.dealerId, dealerId));

  return {
    avgRating:   row?.avgRating != null ? Math.round(Number(row.avgRating) * 10) / 10 : null,
    reviewCount: Number(row?.reviewCount ?? 0),
  };
}

/** Paginated live listings for a specific dealer, newest first. */
export async function findDealerListings(dealerId: number, page: number, limit: number) {
  const offset = (page - 1) * limit;
  const where  = and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live"));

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

/** Aggregate dashboard statistics for a dealer. */
export async function getDealerStats(dealerId: number) {
  const [all, live, pending, rejected, views] = await Promise.all([
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId)),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "pending"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "rejected"))),
    db.select({ total: sum(listingsTable.views) }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId)),
  ]);

  return {
    totalListings:    Number(all[0].cnt),
    liveListings:     Number(live[0].cnt),
    pendingListings:  Number(pending[0].cnt),
    rejectedListings: Number(rejected[0].cnt),
    totalViews:       Number(views[0].total ?? 0),
  };
}

// ── Reviews ───────────────────────────────────────────────────────────────────

/** All reviews for a dealer, joined with the reviewer's name, newest first. */
export async function findDealerReviews(dealerId: number) {
  return db
    .select({
      id:        dealerReviewsTable.id,
      rating:    dealerReviewsTable.rating,
      comment:   dealerReviewsTable.comment,
      createdAt: dealerReviewsTable.createdAt,
      userId:    dealerReviewsTable.userId,
      userName:  usersTable.name,
    })
    .from(dealerReviewsTable)
    .innerJoin(usersTable, eq(dealerReviewsTable.userId, usersTable.id))
    .where(eq(dealerReviewsTable.dealerId, dealerId))
    .orderBy(desc(dealerReviewsTable.createdAt));
}

/**
 * Upserts a review — one review per user per dealer.
 * Rating is rounded to the nearest integer to match the `integer` column type.
 */
export async function upsertDealerReview(
  dealerId: number,
  userId:   number,
  rating:   number,
  comment:  string | null,
): Promise<void> {
  // Clamp to the valid [1, 5] star range before writing — the integer column
  // has no DB-level check constraint so an unclamped value (e.g. 0, 99) would
  // store silently and corrupt aggregate averages.
  const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
  await db
    .insert(dealerReviewsTable)
    .values({ dealerId, userId, rating: safeRating, comment })
    .onConflictDoUpdate({
      target: [dealerReviewsTable.dealerId, dealerReviewsTable.userId],
      set:    { rating: safeRating, comment },
    });
}

// ── Writes ─────────────────────────────────────────────────────────────────────

/** Creates a new dealer record.  Returns the persisted row. */
export async function createDealer(
  values: typeof dealersTable.$inferInsert,
): Promise<typeof dealersTable.$inferSelect> {
  const [dealer] = await db.insert(dealersTable).values(values).returning();
  return dealer;
}

/** Partially updates a dealer row.  Returns the updated record. */
export async function updateDealer(
  id:     number,
  fields: Partial<typeof dealersTable.$inferInsert>,
): Promise<typeof dealersTable.$inferSelect> {
  const [updated] = await db
    .update(dealersTable)
    .set(fields)
    .where(eq(dealersTable.id, id))
    .returning();
  return updated;
}
