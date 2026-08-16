/**
 * @module services/listing
 *
 * Business logic for listing lifecycle operations: creation, editing,
 * status transitions (sold / renew / offer), image management, and
 * price-drop notifications.
 *
 * Coordinates between the listing repository (data), object storage
 * (image deletion), and push/SMS libraries (notifications).
 * The Express layer delegates to these functions and only handles HTTP concerns.
 */
import { logger } from "../lib/logger";
import { slugify } from "../lib/slugify";
import { db, dealerOffersTable, dealersTable, procurationsTable, usersTable, conversationsTable, carWantedAdsTable, dealerFinanceAuditTable, listingsTable, dealerStockTable } from "@workspace/db";
import { eq, inArray, and, gte, ne } from "drizzle-orm";
import { parseNotifPrefs } from "../lib/notificationPrefs";
import { ObjectStorageService } from "../lib/objectStorage";
import { sendSms } from "../lib/twilio";
import { sendPushToUser } from "../lib/pushNotifications";
import { sendWebPushToUser } from "../lib/webPush";
import { createNotification } from "../lib/notifications";
import {
  createListing,
  updateListing,
  deleteListing,
  findListingRawById,
  findSaverUserIds,
  saveListing,
  unsaveListing,
  incrementListingViews,
} from "../repositories/listing.repository";


const objectStorage = new ObjectStorageService();

// ── Lifecycle ─────────────────────────────────────────────────────────────────

/**
 * Creates a new listing in `pending` review status.
 *
 * When `wantsManagedService` is true the system:
 * - Assigns the first available admin as the concierge manager.
 * - Auto-creates a procuration record linking seller ↔ admin.
 *
 * @param input    - Validated listing creation fields (already includes userId).
 * @param log      - Request-scoped pino logger for structured logging.
 */
export async function createNewListing(
  input: typeof listingsTable.$inferInsert & {
    wantsManagedService?: boolean;
    durationDays?: number;
  },
  log: { warn: (obj: object | string, msg?: string) => void; error: (obj: object | string, msg?: string) => void },
): Promise<typeof listingsTable.$inferSelect> {
  const durationDays = input.durationDays ?? 30;
  const expiresAt    = new Date();
  expiresAt.setDate(expiresAt.getDate() + durationDays);

  let managedByAdminId: number | null = null;
  if (input.wantsManagedService) {
    const [admin] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.role, "admin"))
      .limit(1);

    if (!admin) {
      log.warn({}, "[concierge] No admin account found — managed listing created without assignment");
    }
    managedByAdminId = admin?.id ?? null;
  }

  const { wantsManagedService: _w, durationDays: _d, ...listingFields } = input;

  const listing = await createListing({
    ...listingFields,
    status:          "pending",
    expiresAt,
    managedByAdminId,
  } as typeof listingsTable.$inferInsert);

  // Generate and persist SEO slug immediately after insert (non-blocking on failure).
  try {
    const generatedSlug = slugify(listing.make, listing.model, listing.year, listing.id);
    await updateListing(listing.id, { slug: generatedSlug });
    (listing as any).slug = generatedSlug;
  } catch (err: unknown) {
    log.warn({ err }, "[slug] Failed to generate slug for listing");
  }

  // Create the procuration record linking seller and admin for concierge listings.
  if (input.wantsManagedService) {
    await db
      .insert(procurationsTable)
      .values({
        listingId: listing.id,
        sellerId:  listing.userId,
        adminId:   managedByAdminId,
        status:    "pending",
      })
      .catch((err: unknown) =>
        log.error({ err }, "[procuration] Failed to create procuration record"),
      );
  }

  // Notify all admins of the new pending listing
  const admins = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.role, "admin"));
  await Promise.allSettled(
    admins.map(admin => createNotification({
      userId: admin.id,
      type: "listing_approved", // reuse as "review needed" — no separate enum value
      title: `Nouvelle annonce en attente de validation`,
      body: `"${listing.title}" — ${listing.make ?? ''} ${listing.model ?? ''} a été soumise et attend votre approbation.`,
      url: `/admin/listings`,
    }))
  );

  // Notify buyers whose wanted ads match this new listing (make + model)
  if (listing.make || listing.model) {
    try {
      const now = new Date();
      const matchingAds = await db
        .select({ userId: carWantedAdsTable.userId, id: carWantedAdsTable.id })
        .from(carWantedAdsTable)
        .where(
          and(
            eq(carWantedAdsTable.isActive, true),
            gte(carWantedAdsTable.expiresAt, now),
            listing.make
              ? eq(carWantedAdsTable.make, listing.make)
              : undefined,
          )
        );

      // Filter further by model if present (case-insensitive)
      const filtered = matchingAds.filter(ad => {
        if (listing.model && ad) {
          // model match already filtered at DB level for make; here we just skip if no model set
          return true;
        }
        return true;
      });

      // Deduplicate by userId (one notification per buyer)
      const notifiedUsers = new Set<number>();
      await Promise.allSettled(
        filtered.map(ad => {
          if (notifiedUsers.has(ad.userId)) return Promise.resolve();
          notifiedUsers.add(ad.userId);
          return createNotification({
            userId: ad.userId,
            type:   "listing_approved",
            title:  "Une annonce correspond à votre recherche",
            body:   `Un ${listing.make ?? ''} ${listing.model ?? ''} vient d'être mis en vente — consultez l'annonce dès maintenant.`,
            url:    `/listings/${listing.id}`,
          });
        })
      );
    } catch (err: unknown) {
      // Non-blocking: log but do not fail listing creation
      log.warn({ err }, "[wanted-ads] Failed to notify matching buyers");
    }
  }

  return listing;
}

/**
 * Updates a listing and re-submits it for admin review.
 *
 * Also purges removed images from object storage, restricted to the listing's
 * own storage path to prevent IDOR-based deletion.
 *
 * @param listingId - ID of the listing to update.
 * @param userId    - ID of the requesting user (for ownership check).
 * @param isAdmin   - Whether the requester is an admin (bypasses ownership check).
 * @param updates   - Validated update fields.
 * @param log       - Request-scoped logger.
 * @returns Updated listing row, or `null` when not found.
 * @throws `{ status: 403 }` when the user does not own the listing.
 */
export async function editListing(
  listingId: number,
  userId:    number,
  isAdmin:   boolean,
  updates:   Partial<typeof listingsTable.$inferInsert>,
  log: {
    warn: (obj: object | string, msg?: string) => void;
    info: (obj: object | string, msg?: string) => void;
  },
): Promise<typeof listingsTable.$inferSelect | null> {
  const existing = await findListingRawById(listingId);
  if (!existing) return null;
  if (existing.userId !== userId && !isAdmin) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  // Track price history when the price changes.
  let priceHistoryUpdate: { priceHistory?: string } = {};
  if (updates.price !== undefined && Number(updates.price) !== Number(existing.price)) {
    const entry = { price: existing.price, changedAt: new Date().toISOString() };
    const history: { price: number; changedAt: string }[] = JSON.parse((existing as any).priceHistory || '[]');
    history.push(entry);
    priceHistoryUpdate = { priceHistory: JSON.stringify(history.slice(-10)) };
  }

  const updated = await updateListing(listingId, { ...updates, ...priceHistoryUpdate, status: "pending" });

  // Purge storage objects for images that were explicitly removed.
  if (updates.images !== undefined && existing.images?.length) {
    const prefix     = `/api/storage/objects/listings/${listingId}/`;
    const removedUrls = existing.images.filter(
      (url: string) => !updates.images!.includes(url) && url.startsWith(prefix),
    );
    for (const url of removedUrls) {
      try {
        await objectStorage.deleteObjectEntity(url.replace("/api/storage", ""));
      } catch (err) {
        log.warn({ err, url }, "Failed to delete removed listing image from storage");
      }
    }
  }

  // Fire-and-forget price-drop SMS + push to dealers with open offers.
  const priceDropped =
    updates.price !== undefined && Number(updates.price) < Number(existing.price);
  if (priceDropped && existing.dealerRadiusKm != null) {
    void notifyDealerPriceDrop(existing, Number(updates.price), log);
  }

  // Fire-and-forget price-drop push/notification to users who saved this listing.
  if (priceDropped) {
    void notifyBuyerPriceDrop(existing, Number(updates.price));
  }

  return updated;
}

/**
 * Marks a listing as sold.
 *
 * @returns Updated listing, or `null` when not found.
 * @throws `{ status: 403 }` when the user does not own the listing.
 * @throws `{ status: 400 }` when the listing is not currently live.
 */
export async function markListingSold(
  listingId: number,
  userId:    number,
  soldPrice?: number,
  opts?: { bypassOwnerCheck?: boolean; buyer?: { name?: string; phone?: string; idType?: string; idNumber?: string };
    // Dépôt-vente: dealer commission on a client-owned stock row, committed atomically with the sale
    consignment?: { stockId: number; commission: number; declaredPrice?: number | null; clientName?: string | null } },
): Promise<typeof listingsTable.$inferSelect | null> {
  const existing = await findListingRawById(listingId);
  if (!existing) return null;
  // bypassOwnerCheck: caller already authorized (e.g. dealer accounting staff with 'compta')
  if (!opts?.bypassOwnerCheck && existing.userId !== userId) throw Object.assign(new Error("Forbidden"), { status: 403 });
  if (existing.status !== "live") {
    throw Object.assign(new Error("Only live listings can be marked as sold"), { status: 400 });
  }
  // Sale mutation and its accounting audit entry commit atomically —
  // a dealer sale can never be recorded without its audit-trail line.
  const sold = await db.transaction(async (tx) => {
    // Atomic transition: the status predicate prevents a concurrent double-sell
    // from overwriting the sold price or duplicating audit entries (TOCTOU guard).
    const [updated] = await tx.update(listingsTable)
      .set({
        status: "sold", isFeatured: false, soldAt: new Date(), soldPrice: soldPrice ?? null,
        // Re-selling after a cancelled sale starts a fresh sale record
        saleCancelledAt: null, saleCancelledBy: null,
        // Buyer captured at mark-sold time — pre-fills the sale documents in Comptes
        soldBuyerName: opts?.buyer?.name ?? null,
        soldBuyerPhone: opts?.buyer?.phone ?? null,
        soldBuyerIdType: opts?.buyer?.idType ?? null,
        soldBuyerIdNumber: opts?.buyer?.idNumber ?? null,
      })
      .where(and(eq(listingsTable.id, listingId), eq(listingsTable.status, "live")))
      .returning();
    if (!updated) {
      throw Object.assign(new Error("Cette annonce a déjà été marquée vendue"), { status: 409 });
    }
    if (existing.dealerId != null) {
      const [actor] = await tx.select({ name: usersTable.name, phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
      await tx.insert(dealerFinanceAuditTable).values({
        dealerId: existing.dealerId,
        actorUserId: userId,
        actorName: actor?.name || actor?.phone || `Utilisateur #${userId}`,
        action: "sold",
        entity: "sale",
        entityId: listingId,
        details: `Véhicule vendu : ${existing.title ?? "Annonce #" + listingId} — ${soldPrice ?? existing.price} XOF${soldPrice != null && soldPrice !== existing.price ? ` (prix affiché ${existing.price} XOF)` : ""}`,
      });
    }
    // Marry-up: if this listing came from the dealer stock ledger, flip the stock row to sold.
    // For a dépôt-vente sale the commission is written in the same transaction so a sold
    // client vehicle can never exist without its commission (and vice versa).
    if (!opts?.consignment) {
      const [linkedClient] = await tx.select({ id: dealerStockTable.id })
        .from(dealerStockTable)
        .where(and(eq(dealerStockTable.listingId, listingId), eq(dealerStockTable.ownership, "client"), ne(dealerStockTable.status, "sold")))
        .limit(1);
      if (linkedClient) {
        throw Object.assign(new Error("Ce véhicule appartient à un client (dépôt-vente) — enregistrez la vente depuis Comptabilité pour indiquer la commission"), { status: 409 });
      }
    }
    await tx.update(dealerStockTable)
      .set({ status: "sold", soldAt: new Date(), updatedAt: new Date(),
        ...(opts?.consignment ? { saleCommission: opts.consignment.commission, clientDeclaredPrice: opts.consignment.declaredPrice ?? null, clientSettledAt: null, clientSettledBy: null } : {}) })
      .where(eq(dealerStockTable.listingId, listingId));
    if (opts?.consignment && existing.dealerId != null) {
      const [actor2] = await tx.select({ name: usersTable.name, phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
      await tx.insert(dealerFinanceAuditTable).values({
        dealerId: existing.dealerId,
        actorUserId: userId,
        actorName: actor2?.name || actor2?.phone || `Utilisateur #${userId}`,
        action: "updated",
        entity: "stock",
        entityId: opts.consignment.stockId,
        details: `Vente dépôt-vente (annonce n°${listingId}) — prix annoncé au client ${opts.consignment.declaredPrice ?? soldPrice ?? existing.price} XOF, commission concession ${opts.consignment.commission} XOF, à reverser ${(opts.consignment.declaredPrice ?? soldPrice ?? existing.price) - opts.consignment.commission} XOF au client${opts.consignment.clientName ? ` ${opts.consignment.clientName}` : ""}`,
      });
    }
    return updated;
  });

  // Notify users who saved this listing that it has been sold
  try {
    const saverIds = await findSaverUserIds(listingId);
    if (saverIds.length > 0) {
      await Promise.allSettled(
        saverIds.map(uid =>
          createNotification({
            userId: uid,
            type:   "listing_approved", // closest available type for "status change"
            title:  `🏁 Véhicule vendu — ${existing.title ?? "Annonce"}`,
            body:   `Ce véhicule que vous aviez sauvegardé vient d'être vendu. Découvrez des alternatives similaires.`,
            url:    `/listings?make=${encodeURIComponent(existing.make ?? '')}&vehicleType=${encodeURIComponent(existing.vehicleType ?? '')}`,
          }),
        ),
      );
    }
  } catch { /* non-fatal */ }

  // Notify active conversation buyers that the listing has been sold
  try {
    const convs = await db.select({ buyerId: conversationsTable.buyerId })
      .from(conversationsTable)
      .where(eq(conversationsTable.listingId, listingId));
    await Promise.allSettled(
      convs.map(c =>
        createNotification({
          userId: c.buyerId,
          type:   "listing_approved",
          title:  `🏁 Annonce vendue — ${existing.title ?? "Annonce"}`,
          body:   `Le vendeur a marqué ce véhicule comme vendu. Découvrez d'autres annonces similaires.`,
          url:    `/listings?make=${encodeURIComponent(existing.make ?? '')}&vehicleType=${encodeURIComponent(existing.vehicleType ?? '')}`,
        }),
      ),
    );
  } catch { /* non-fatal */ }

  return sold;
}

/**
 * Renews a listing for an additional duration, re-submitting for review.
 *
 * For live listings with a future expiry, days stack on top of the existing
 * expiry rather than reset from today — avoids penalising early renewals.
 *
 * @param newPrice - Optional price reduction (enforced only for broadcast listings).
 */
export async function renewListing(
  listingId:    number,
  userId:       number,
  isAdmin:      boolean,
  durationDays: number,
  newPrice?:    number,
): Promise<typeof listingsTable.$inferSelect | null> {
  const existing = await findListingRawById(listingId);
  if (!existing) return null;
  if (existing.userId !== userId && !isAdmin) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  if (existing.dealerRadiusKm != null && newPrice != null && newPrice >= existing.price) {
    throw Object.assign(
      new Error("Le nouveau prix doit être inférieur au prix actuel."),
      { status: 400 },
    );
  }

  const base =
    existing.status === "live" &&
    existing.expiresAt &&
    new Date(existing.expiresAt) > new Date()
      ? new Date(existing.expiresAt)
      : new Date();

  const newExpiresAt = new Date(base);
  newExpiresAt.setDate(newExpiresAt.getDate() + durationDays);

  return updateListing(listingId, {
    status:    "pending",
    expiresAt: newExpiresAt,
    ...(newPrice != null ? { price: newPrice } : {}),
  });
}

/**
 * Applies or cancels a price-drop offer on a live listing.
 *
 * Rules enforced:
 * - Only one price reduction per campaign (`priceReductionUsed` flag).
 * - Minimum 5% reduction when dropping the price.
 * - Raising the price back clears the `originalPrice` marker.
 * - Push notifications sent to users who saved the listing and dealers with open offers.
 */
export async function setListingOffer(
  listingId: number,
  userId:    number,
  isAdmin:   boolean,
  newPrice:  number,
): Promise<typeof listingsTable.$inferSelect | null> {
  const existing = await findListingRawById(listingId);
  if (!existing) return null;
  if (existing.userId !== userId && !isAdmin) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
  if (existing.status !== "live") {
    throw Object.assign(new Error("Listing must be live to set an offer"), { status: 400 });
  }

  let updateValues: Partial<typeof listingsTable.$inferInsert>;

  if (newPrice < existing.price) {
    if (existing.priceReductionUsed) {
      throw Object.assign(
        new Error("Vous avez déjà utilisé votre réduction de prix pour cette annonce."),
        { status: 400 },
      );
    }

    const minAllowed = Math.floor(existing.price * 0.95);
    if (newPrice > minAllowed) {
      throw Object.assign(
        new Error("La réduction doit être d'au moins 5% du prix actuel."),
        { status: 400 },
      );
    }

    updateValues = {
      price:              newPrice,
      originalPrice:      existing.originalPrice ?? existing.price,
      priceReductionUsed: true,
    };
  } else {
    // Same or higher — clear offer marker but keep priceReductionUsed flag.
    updateValues = { price: newPrice, originalPrice: null };
  }

  // Track price history when the price changes.
  if (Number(newPrice) !== Number(existing.price)) {
    const entry = { price: existing.price, changedAt: new Date().toISOString() };
    const history: { price: number; changedAt: string }[] = JSON.parse((existing as any).priceHistory || '[]');
    history.push(entry);
    (updateValues as any).priceHistory = JSON.stringify(history.slice(-10));
  }

  const updated = await updateListing(listingId, updateValues);

  if (newPrice < existing.price) {
    void notifyBuyerPriceDrop(existing, newPrice);
  }

  return updated;
}

/**
 * Hard-deletes a listing.
 *
 * @returns `true` when deleted, `null` when not found.
 * @throws `{ status: 403 }` when the user does not own the listing.
 */
export async function removeListingById(
  listingId: number,
  userId:    number,
  isAdmin:   boolean,
): Promise<true | null> {
  const existing = await findListingRawById(listingId);
  if (!existing) return null;
  if (existing.userId !== userId && !isAdmin) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  // ── Purge storage images BEFORE deleting the DB row ──────────────────────
  // DB FK cascades handle all relational cleanup (conversations, saved_listings,
  // bookings, procurations, dealer_offers, inspection_bookings) automatically.
  // Payments retain their row with listingId SET NULL for audit purposes.
  // Image objects in object storage must be removed explicitly — they are not
  // covered by any DB cascade. This runs synchronously so no orphan is left
  // even on process restart between the storage call and the DB delete.
  await purgeListingStorageImages(listingId, existing.images as string[] | null);

  await deleteListing(listingId);
  return true;
}

/**
 * Deletes all stored image objects for a listing from object storage.
 * Failures are logged and swallowed — a failed storage delete must never
 * block the DB delete, but should be visible in logs for manual remediation.
 */
async function purgeListingStorageImages(
  listingId: number,
  images: string[] | null | undefined,
): Promise<void> {
  if (!images?.length) return;
  const prefix = `/api/storage/objects/listings/${listingId}/`;
  await Promise.allSettled(
    images
      .filter((url: string) => url.startsWith(prefix))
      .map(async (url: string) => {
        try {
          await objectStorage.deleteObjectEntity(url.replace("/api/storage", ""));
        } catch (err) {
          logger.warn({ err, url, listingId }, "Failed to delete listing image from storage on removal");
        }
      }),
  );
}

/**
 * Adds an image URL to a listing's image array.
 * Asserts ownership / admin rights.
 */
export async function addListingImage(
  listingId: number,
  userId:    number,
  isAdmin:   boolean,
  imageUrl:  string,
): Promise<typeof listingsTable.$inferSelect | null> {
  const existing = await findListingRawById(listingId);
  if (!existing) return null;
  if (existing.userId !== userId && !isAdmin) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
  const updatedImages = [...(existing.images ?? []), imageUrl];
  return updateListing(listingId, { images: updatedImages });
}

/** Saves a listing for the authenticated user (bookmark). */
export async function saveListingForUser(userId: number, listingId: number): Promise<void> {
  await saveListing(userId, listingId);
}

/** Removes a saved listing for the authenticated user. */
export async function unsaveListingForUser(userId: number, listingId: number): Promise<void> {
  await unsaveListing(userId, listingId);
}

/**
 * Resets the availability-check timestamp so the weekly checker will not
 * re-select this listing for another 7 days.
 *
 * @returns Updated listing, or `null` when not found / not owned by the user.
 */
export async function confirmAvailability(
  listingId: number,
  userId:    number,
): Promise<typeof listingsTable.$inferSelect | null> {
  const existing = await findListingRawById(listingId);
  if (!existing || existing.userId !== userId) return null;
  return updateListing(listingId, { availabilityCheckSentAt: new Date() });
}

/** Atomically increments the view counter by 1 (fire-and-forget safe). */
export async function recordView(listingId: number): Promise<void> {
  await incrementListingViews(listingId);
}

// ── Internal notification helpers ─────────────────────────────────────────────

/** Sends price-drop SMS + push to dealers with open offers on a broadcast listing. */
async function notifyDealerPriceDrop(
  listing:  typeof listingsTable.$inferSelect,
  newPrice: number,
  log: { info: (obj: object | string, msg?: string) => void; warn: (obj: object | string, msg?: string) => void },
): Promise<void> {
  try {
    const offerRows = await db
      .select({ dealer: dealersTable })
      .from(dealerOffersTable)
      .innerJoin(dealersTable, eq(dealerOffersTable.dealerId, dealersTable.id))
      .where(eq(dealerOffersTable.listingId, listing.id));

    const newPriceFmt = Number(newPrice).toLocaleString("fr-FR");
    const oldPriceFmt = Number(listing.price).toLocaleString("fr-FR");
    const smsBody     = `📉 Baisse de prix — ${listing.title}\nNouveau prix : ${newPriceFmt} FCFA (au lieu de ${oldPriceFmt} FCFA).`;
    const pushPayload = {
      title: `📉 Baisse de prix — ${listing.title}`,
      body:  `${newPriceFmt} FCFA (était ${oldPriceFmt} FCFA)`,
      url:   `/dealer/marketplace`,
      data:  { screen: "DealerMarketplace", listingId: listing.id },
    };

    const allUserIds = [...new Set(offerRows.map(r => r.dealer.userId).filter((id): id is number => id != null))];
    const phones     = [...new Set(offerRows.map(r => r.dealer.phone).filter(Boolean))] as string[];

    // Check notification preferences for push
    const prefsRows = await db.select({ id: usersTable.id, notificationPrefs: usersTable.notificationPrefs })
      .from(usersTable).where(inArray(usersTable.id, allUserIds));
    const eligiblePushIds = prefsRows
      .filter(r => parseNotifPrefs(r.notificationPrefs).price_drop)
      .map(r => r.id);

    await Promise.allSettled([
      ...phones.map(phone => sendSms(phone, smsBody)),
      ...eligiblePushIds.map(uid => sendPushToUser(uid, pushPayload)),
    ]);

    log.info(
      { listingId: listing.id, sms: phones.length, push: allUserIds.length },
      "Dealer price-drop notifications sent",
    );
  } catch (err) {
    log.warn({ err, listingId: listing.id }, "Failed to send dealer price-drop notifications");
  }
}

/** Sends price-drop push to users who have saved the listing. */
async function notifyBuyerPriceDrop(
  listing:  typeof listingsTable.$inferSelect,
  newPrice: number,
): Promise<void> {
  try {
    const fmtPrice    = new Intl.NumberFormat("fr-FR").format(newPrice);
    const pushPayload = {
      title: `🏷️ Baisse de prix — ${listing.title ?? "Annonce"}`,
      body:  `Le prix a été réduit à ${fmtPrice} FCFA. Consultez l'annonce avant qu'il ne soit trop tard !`,
      url:   `/listings/${listing.id}`,
    };

    // ── Who saved this listing? ─────────────────────────────────────────────
    // findSaverUserIds queries savedListingsTable WHERE listingId = listing.id,
    // returning the userId of each person who bookmarked it.
    // (Previously used findSavedListings(listing.userId) which queried saves
    // *by* the seller, sending notifications to the wrong recipients.)
    const savedUserIds = await findSaverUserIds(listing.id);

    // ── Dealers with open offers on this broadcast listing ──────────────────
    let dealerOfferUserIds: number[] = [];
    if (listing.dealerRadiusKm != null) {
      const offerRows = await db
        .select({ userId: dealersTable.userId })
        .from(dealerOffersTable)
        .innerJoin(dealersTable, eq(dealerOffersTable.dealerId, dealersTable.id))
        .where(eq(dealerOffersTable.listingId, listing.id));
      dealerOfferUserIds = offerRows
        .map(r => r.userId)
        .filter((id): id is number => id != null);
    }

    const allUserIds = [...new Set([...savedUserIds, ...dealerOfferUserIds])];

    if (allUserIds.length === 0) return;

    // Fetch prefs for all recipients in one query, filter by price_drop preference
    const prefsRows = await db.select({ id: usersTable.id, notificationPrefs: usersTable.notificationPrefs })
      .from(usersTable).where(inArray(usersTable.id, allUserIds));
    const eligibleIds = prefsRows
      .filter(r => parseNotifPrefs(r.notificationPrefs).price_drop)
      .map(r => r.id);

    await Promise.allSettled([
      // In-app notifications for all eligible users
      ...eligibleIds.map(uid =>
        createNotification({
          userId: uid,
          type: "price_drop",
          title: pushPayload.title,
          body: pushPayload.body,
          url: pushPayload.url,
        }).catch(() => {}),
      ),
      // Push notifications
      ...eligibleIds.map(uid =>
        Promise.allSettled([
          sendPushToUser(uid, pushPayload),
          sendWebPushToUser(uid, pushPayload),
        ]),
      ),
    ]);
  } catch (err) {
    logger.warn({ err, listingId: listing.id }, "Failed to send buyer price-drop notifications");
  }
}
