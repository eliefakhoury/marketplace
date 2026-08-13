/**
 * @module lib/auctionScheduler
 *
 * Background job that runs every 30 seconds:
 * - Transitions "scheduled" → "live" when startsAt <= now
 * - Closes "live" auctions when endsAt <= now
 *   - Sets status = "ended"
 *   - Sets winnerId = currentBidderId if reserve is met (or no reserve)
 *   - Sends WhatsApp notifications to winner and seller
 *   - Sets winnerNotifiedAt
 */
import { eq, and, lte, sql } from "drizzle-orm";
import { db, auctionsTable, usersTable, listingsTable } from "@workspace/db";
import { logger } from "./logger";
import { sendWhatsAppMessage } from "./twilio";

const CHECK_INTERVAL_MS = 30 * 1000; // every 30 seconds

async function activateScheduledAuctions(): Promise<void> {
  try {
    const result = await db
      .update(auctionsTable)
      .set({ status: "live", updatedAt: new Date() })
      .where(
        and(
          eq(auctionsTable.status, "scheduled"),
          lte(auctionsTable.startsAt, new Date()),
        ),
      )
      .returning({ id: auctionsTable.id });

    if (result.length > 0) {
      logger.info({ count: result.length, ids: result.map((r) => r.id) }, "Auctions activated (scheduled → live)");
    }
  } catch (err) {
    logger.error({ err }, "Failed to activate scheduled auctions");
  }
}

async function closeLiveAuctions(): Promise<void> {
  try {
    // Find all live auctions whose endsAt has passed
    const expiredAuctions = await db
      .select({
        id: auctionsTable.id,
        listingId: auctionsTable.listingId,
        sellerId: auctionsTable.sellerId,
        currentBid: auctionsTable.currentBid,
        currentBidderId: auctionsTable.currentBidderId,
        reservePrice: auctionsTable.reservePrice,
      })
      .from(auctionsTable)
      .where(
        and(
          eq(auctionsTable.status, "live"),
          lte(auctionsTable.endsAt, new Date()),
        ),
      );

    for (const auction of expiredAuctions) {
      try {
        await closeAuction(auction);
      } catch (err) {
        logger.error({ err, auctionId: auction.id }, "Failed to close auction");
      }
    }
  } catch (err) {
    logger.error({ err }, "Failed to query expired auctions");
  }
}

async function closeAuction(auction: {
  id: number;
  listingId: number;
  sellerId: number;
  currentBid: number | null;
  currentBidderId: number | null;
  reservePrice: number | null;
}): Promise<void> {
  const reserveMet =
    auction.reservePrice === null ||
    (auction.currentBid !== null && auction.currentBid >= auction.reservePrice);

  const winnerId =
    auction.currentBidderId !== null && reserveMet
      ? auction.currentBidderId
      : null;

  const now = new Date();

  await db
    .update(auctionsTable)
    .set({
      status: "ended",
      winnerId: winnerId ?? undefined,
      winnerNotifiedAt: winnerId ? now : undefined,
      updatedAt: now,
    })
    .where(eq(auctionsTable.id, auction.id));

  logger.info(
    { auctionId: auction.id, winnerId, reserveMet },
    "Auction closed",
  );

  // Fetch listing title for notification messages
  let listingTitle = "votre véhicule";
  try {
    const [listing] = await db
      .select({ title: listingsTable.title })
      .from(listingsTable)
      .where(eq(listingsTable.id, auction.listingId))
      .limit(1);
    if (listing) listingTitle = listing.title;
  } catch (err) {
    logger.warn({ err, auctionId: auction.id }, "Could not fetch listing title for notification");
  }

  // Send notifications
  if (winnerId) {
    // Notify winner
    try {
      const [winner] = await db
        .select({ phone: usersTable.phone, name: usersTable.name })
        .from(usersTable)
        .where(eq(usersTable.id, winnerId))
        .limit(1);

      if (winner?.phone) {
        const bidStr = auction.currentBid?.toLocaleString("fr-CI") ?? "—";
        await sendWhatsAppMessage(
          winner.phone,
          `🏆 Félicitations ${winner.name ?? ""} ! Vous avez remporté l'enchère AutoMoto pour « ${listingTitle} » avec une offre de ${bidStr} FCFA. Contactez le vendeur pour finaliser la transaction.`,
        );
        logger.info({ auctionId: auction.id, winnerId }, "Winner notified via WhatsApp");
      }
    } catch (err) {
      logger.error({ err, auctionId: auction.id, winnerId }, "Failed to notify winner");
    }

    // Notify seller
    try {
      const [seller] = await db
        .select({ phone: usersTable.phone, name: usersTable.name })
        .from(usersTable)
        .where(eq(usersTable.id, auction.sellerId))
        .limit(1);

      if (seller?.phone) {
        const bidStr = auction.currentBid?.toLocaleString("fr-CI") ?? "—";
        await sendWhatsAppMessage(
          seller.phone,
          `🎉 Votre enchère AutoMoto pour « ${listingTitle} » est terminée ! Prix de vente : ${bidStr} FCFA. Contactez l'acheteur pour finaliser la transaction.`,
        );
        logger.info({ auctionId: auction.id, sellerId: auction.sellerId }, "Seller notified via WhatsApp");
      }
    } catch (err) {
      logger.error({ err, auctionId: auction.id, sellerId: auction.sellerId }, "Failed to notify seller");
    }
  } else {
    // No winner — notify seller
    try {
      const [seller] = await db
        .select({ phone: usersTable.phone, name: usersTable.name })
        .from(usersTable)
        .where(eq(usersTable.id, auction.sellerId))
        .limit(1);

      if (seller?.phone) {
        const reason =
          auction.currentBidderId === null
            ? "Aucune offre n'a été placée."
            : "Le prix de réserve n'a pas été atteint.";
        await sendWhatsAppMessage(
          seller.phone,
          `🔚 Votre enchère AutoMoto pour « ${listingTitle} » est terminée sans acquéreur. ${reason} Vous pouvez remettre votre annonce en vente.`,
        );
        logger.info({ auctionId: auction.id, sellerId: auction.sellerId }, "Seller notified (no winner) via WhatsApp");
      }
    } catch (err) {
      logger.error({ err, auctionId: auction.id, sellerId: auction.sellerId }, "Failed to notify seller (no winner)");
    }
  }
}

async function runAuctionScheduler(): Promise<void> {
  await activateScheduledAuctions();
  await closeLiveAuctions();
}

export function startAuctionScheduler(): void {
  runAuctionScheduler();
  setInterval(runAuctionScheduler, CHECK_INTERVAL_MS);
  logger.info("Auction scheduler started (interval: 30s)");
}
