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
  // Strip internal-only fields before sending to the client:
  // - managedByAdminId: internal concierge assignment
  // - soldBuyer*: buyer PII captured at mark-sold time, only exposed through the
  //   compta-authorized sale-document data-pack route — never on public listings.
  const {
    managedByAdminId: _stripped,
    soldBuyerName: _b1,
    soldBuyerPhone: _b2,
    soldBuyerIdType: _b3,
    soldBuyerIdNumber: _b4,
    ...publicListing
  } = listing as typeof listing & {
    managedByAdminId?: number | null;
  };

  // Derive the quick-responder label from the seller's stored average.
  // "Rapide" when avg response is 2 hours or less — shown as a badge on listing cards.
  const sellerResponseLabel: 'Rapide' | null =
    seller?.avgResponseHours != null && seller.avgResponseHours <= 2 ? 'Rapide' : null;

  return {
    ...publicListing,
    sellerVerified: seller ? (seller.identityVerifiedAt != null) : false,
    sellerResponseLabel,
    seller: seller
      ? {
          id:              seller.id,
          name:            seller.name,
          avatarUrl:       seller.avatarUrl,
          bio:             seller.bio ?? null,
          contactHours:    seller.contactHours ?? null,
          vacationMode:    seller.vacationMode,
          vacationMessage: seller.vacationMessage ?? null,
          createdAt:       seller.createdAt,
        }
      : null,
    dealer: dealer
      ? { id: dealer.id, name: dealer.name, logoUrl: dealer.logoUrl, address: dealer.address, city: dealer.city, phone: dealer.phone }
      : null,
    inspection: inspection ?? null,
  };
}
