/**
 * @module formatters/listing
 *
 * Shapes raw database listing rows into public API response objects.
 *
 * Centralising this transformation means every route that returns a listing
 * uses the same field set, stripping internal-only columns (e.g.
 * `managedByAdminId`) in one place rather than in each route handler.
 */
import type { listingsTable, usersTable, dealersTable } from "@workspace/db";

/**
 * Shapes a raw `listingsTable` row into the public API response.
 *
 * - `managedByAdminId` is stripped — it is an internal concierge-assignment
 *   field that must never be exposed to clients.
 * - `seller` and `dealer` are embedded as condensed objects when provided.
 *
 * @param listing - Raw row from `listingsTable`.
 * @param seller  - Optional joined user row (owner of the listing).
 * @param dealer  - Optional joined dealer row (dealership context, if applicable).
 */
export function formatListing(
  listing: typeof listingsTable.$inferSelect,
  seller?: typeof usersTable.$inferSelect | null,
  dealer?: typeof dealersTable.$inferSelect | null,
  inspection?: { completedAt: Date | null; checklistJson: string | null; scannerResultUrl: string | null; inspectorNotes: string | null; inspectorName: string | null } | null,
) {
  // Strip the internal admin-assignment field before sending to the client.
  const { managedByAdminId: _stripped, ...publicListing } = listing as typeof listing & {
    managedByAdminId?: number | null;
  };

  // Both seller and dealer return `null` when absent — consistent nullish
  // value prevents clients from needing to guard against both null and
  // undefined when checking for the presence of joined relations.
  return {
    ...publicListing,
    seller: seller
      ? {
          id:        seller.id,
          name:      seller.name,
          avatarUrl: seller.avatarUrl,
          createdAt: seller.createdAt,
        }
      : null,
    dealer: dealer
      ? { id: dealer.id, name: dealer.name, logoUrl: dealer.logoUrl, address: dealer.address, city: dealer.city, phone: dealer.phone }
      : null,
    inspection: inspection ?? null,
  };
}
