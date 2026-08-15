/**
 * @module lib/auctionScheduler
 *
 * Background job that runs every 30 seconds:
 * - Transitions "scheduled" → "live" when startsAt <= now
 * - Closes "live" auctions when endsAt <= now
 *   - Sets status = "ended"
 *   - Sets winnerId = currentBidderId if reserve is met (or no reserve)
 *   - Sends in-app notifications (+push) to winner and seller
 *   - Sets winnerNotifiedAt
 */
import { eq, and, lte, sql } from "drizzle-orm";
import { db, auctionsTable, usersTable, listingsTable, conversationsTable, messagesTable } from "@workspace/db";
import { logger } from "./logger";
import { createNotification } from "./notifications";
import { sendPushToUser } from "./pushNotifications";
import { parseNotifPrefs } from "./notificationPrefs";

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

export async function closeAuction(auction: {
  id: number;
  listingId: number;
  sellerId: number;
  currentBid: number | null;
  currentBidderId: number | null;
  reservePrice: number | null;
}): Promise<void> {
  const now = new Date();

  // Atomically claim the closure: only the caller that flips live → ended
  // performs side effects (notifications, conversation). Winner is derived
  // from the committed final state, in SQL, so a concurrent last-second bid
  // cannot desync winnerId from currentBid/currentBidderId.
  const [closed] = await db
    .update(auctionsTable)
    .set({
      status: "ended",
      winnerId: sql`CASE WHEN ${auctionsTable.currentBidderId} IS NOT NULL AND (${auctionsTable.reservePrice} IS NULL OR ${auctionsTable.currentBid} >= ${auctionsTable.reservePrice}) THEN ${auctionsTable.currentBidderId} END`,
      updatedAt: now,
    })
    .where(and(
      eq(auctionsTable.id, auction.id),
      eq(auctionsTable.status, "live"),
      lte(auctionsTable.endsAt, now),
    ))
    .returning({
      winnerId: auctionsTable.winnerId,
      currentBid: auctionsTable.currentBid,
      sellerId: auctionsTable.sellerId,
    });

  if (!closed) {
    // Another scheduler instance claimed it, or a late bid extended endsAt.
    logger.info({ auctionId: auction.id }, "Auction closure skipped (already claimed or extended)");
    return;
  }

  const winnerId = closed.winnerId;
  auction.currentBid = closed.currentBid;
  if (winnerId) {
    await db.update(auctionsTable)
      .set({ winnerNotifiedAt: now })
      .where(eq(auctionsTable.id, auction.id));
  }

  logger.info({ auctionId: auction.id, winnerId }, "Auction closed");

  // Fetch listing title + owner for notifications and the conversation
  let listingTitle = "votre véhicule";
  // Canonical conversation seller: the listing owner (dealer principal) — the
  // auction may have been created by a staff member who is not a participant
  // of an existing (listing, buyer) conversation.
  let conversationSellerId = auction.sellerId;
  try {
    const [listing] = await db
      .select({ title: listingsTable.title, userId: listingsTable.userId })
      .from(listingsTable)
      .where(eq(listingsTable.id, auction.listingId))
      .limit(1);
    if (listing) {
      listingTitle = listing.title;
      if (listing.userId != null) conversationSellerId = listing.userId;
    }
  } catch (err) {
    logger.warn({ err, auctionId: auction.id }, "Could not fetch listing for notification");
  }

  const bidStr = auction.currentBid?.toLocaleString("fr-CI") ?? "—";

  // Send notifications (in-app + push where the user opted in)
  if (winnerId) {
    // Open (or reuse) a conversation between winner and seller so the
    // transaction can be finalized directly in the messagerie.
    try {
      const [conv] = await db
        .insert(conversationsTable)
        .values({ listingId: auction.listingId, buyerId: winnerId, sellerId: conversationSellerId })
        .onConflictDoUpdate({
          target: [conversationsTable.listingId, conversationsTable.buyerId],
          set: { lastMessageAt: new Date() },
        })
        .returning({ id: conversationsTable.id });
      if (conv) {
        await db.insert(messagesTable).values({
          conversationId: conv.id,
          senderId: conversationSellerId,
          body: `🏆 Enchère terminée — « ${listingTitle} » vous est adjugé pour ${bidStr} FCFA. Écrivez-nous ici pour convenir du paiement et de la remise du véhicule.`,
        });
      }
      logger.info({ auctionId: auction.id, winnerId }, "Winner-seller conversation opened");
    } catch (err) {
      logger.error({ err, auctionId: auction.id }, "Failed to open winner conversation");
    }

    // Notify winner
    try {
      const [winner] = await db
        .select({ name: usersTable.name, notificationPrefs: usersTable.notificationPrefs })
        .from(usersTable)
        .where(eq(usersTable.id, winnerId))
        .limit(1);

      const winnerTitle = "🏆 Vous avez remporté l'enchère !";
      const winnerBody = `Félicitations ! Vous avez remporté l'enchère pour « ${listingTitle} » avec une offre de ${bidStr} FCFA. Contactez le vendeur pour finaliser la transaction.`;

      await createNotification({
        userId: winnerId,
        type: "listing_approved",
        title: winnerTitle,
        body: winnerBody,
        url: `/encheres/${auction.id}`,
      });

      if (parseNotifPrefs(winner?.notificationPrefs).offers) {
        await sendPushToUser(winnerId, {
          title: winnerTitle,
          body: winnerBody,
          url: `/encheres/${auction.id}`,
          data: { screen: "Auction", auctionId: auction.id },
        }).catch((err) =>
          logger.warn({ err, auctionId: auction.id, winnerId }, "Failed to send winner push"),
        );
      }
      logger.info({ auctionId: auction.id, winnerId }, "Winner notified (in-app + push)");
    } catch (err) {
      logger.error({ err, auctionId: auction.id, winnerId }, "Failed to notify winner");
    }

    // Notify seller
    try {
      const [seller] = await db
        .select({ notificationPrefs: usersTable.notificationPrefs })
        .from(usersTable)
        .where(eq(usersTable.id, auction.sellerId))
        .limit(1);

      const sellerTitle = "🎉 Votre enchère est terminée !";
      const sellerBody = `Votre enchère pour « ${listingTitle} » est terminée ! Prix de vente : ${bidStr} FCFA. Contactez l'acheteur pour finaliser la transaction.`;

      await createNotification({
        userId: auction.sellerId,
        type: "listing_approved",
        title: sellerTitle,
        body: sellerBody,
        url: `/encheres/${auction.id}`,
      });

      if (parseNotifPrefs(seller?.notificationPrefs).offers) {
        await sendPushToUser(auction.sellerId, {
          title: sellerTitle,
          body: sellerBody,
          url: `/encheres/${auction.id}`,
          data: { screen: "Auction", auctionId: auction.id },
        }).catch((err) =>
          logger.warn({ err, auctionId: auction.id, sellerId: auction.sellerId }, "Failed to send seller push"),
        );
      }
      logger.info({ auctionId: auction.id, sellerId: auction.sellerId }, "Seller notified (in-app + push)");
    } catch (err) {
      logger.error({ err, auctionId: auction.id, sellerId: auction.sellerId }, "Failed to notify seller");
    }
  } else {
    // No winner — notify seller
    try {
      const [seller] = await db
        .select({ notificationPrefs: usersTable.notificationPrefs })
        .from(usersTable)
        .where(eq(usersTable.id, auction.sellerId))
        .limit(1);

      const reason =
        auction.currentBidderId === null
          ? "Aucune offre n'a été placée."
          : "Le prix de réserve n'a pas été atteint.";
      const noWinnerTitle = "🔚 Enchère terminée sans acquéreur";
      const noWinnerBody = `Votre enchère pour « ${listingTitle} » est terminée sans acquéreur. ${reason} Vous pouvez remettre votre annonce en vente.`;

      await createNotification({
        userId: auction.sellerId,
        type: "listing_approved",
        title: noWinnerTitle,
        body: noWinnerBody,
        url: `/encheres/${auction.id}`,
      });

      if (parseNotifPrefs(seller?.notificationPrefs).offers) {
        await sendPushToUser(auction.sellerId, {
          title: noWinnerTitle,
          body: noWinnerBody,
          url: `/encheres/${auction.id}`,
          data: { screen: "Auction", auctionId: auction.id },
        }).catch((err) =>
          logger.warn({ err, auctionId: auction.id, sellerId: auction.sellerId }, "Failed to send seller (no winner) push"),
        );
      }
      logger.info({ auctionId: auction.id, sellerId: auction.sellerId }, "Seller notified (no winner, in-app + push)");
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
