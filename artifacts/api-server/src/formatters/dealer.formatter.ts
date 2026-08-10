/**
 * @module formatters/dealer
 *
 * Shapes raw dealer database rows into public API response objects.
 * Merges computed fields (listing count, aggregate rating) that come from
 * separate DB aggregation queries rather than the dealer row itself.
 */
import type { dealersTable } from "@workspace/db";

/** Aggregate rating data returned by `getDealerRating`. */
export interface DealerRatingSummary {
  avgRating: number | null;
  reviewCount: number;
}

/**
 * Shapes a raw `dealersTable` row into the public API response.
 *
 * @param dealer        - Raw row from `dealersTable`.
 * @param totalListings - Precomputed count of live listings.
 * @param rating        - Precomputed average rating and review count.
 */
export function formatDealer(
  dealer: typeof dealersTable.$inferSelect,
  totalListings = 0,
  rating?: DealerRatingSummary,
) {
  return {
    ...dealer,
    totalListings,
    avgRating:   rating?.avgRating   ?? null,
    reviewCount: rating?.reviewCount ?? 0,
  };
}
