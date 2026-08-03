/**
 * Background job: expires live listings whose expiresAt has passed,
 * then notifies the seller via WhatsApp asking if they want to renew.
 */
import { lt, and, isNotNull, eq } from "drizzle-orm";
import { db, listingsTable, usersTable } from "@workspace/db";
import { sendWhatsAppMessage } from "./twilio";
import { logger } from "./logger";

const CHECK_INTERVAL_MS = 60 * 60 * 1000; // every hour

async function runExpiryCheck(): Promise<void> {
  try {
    // Find all live listings whose expiry has passed
    const expired = await db
      .select({
        id: listingsTable.id,
        title: listingsTable.title,
        userId: listingsTable.userId,
        phone: usersTable.phone,
      })
      .from(listingsTable)
      .innerJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(
        and(
          eq(listingsTable.status, "live"),
          isNotNull(listingsTable.expiresAt),
          lt(listingsTable.expiresAt, new Date()),
        ),
      );

    if (expired.length === 0) return;

    logger.info({ count: expired.length }, "Expiring listings");

    // Mark them all expired in one query
    const ids = expired.map((r) => r.id);
    for (const id of ids) {
      await db
        .update(listingsTable)
        .set({ status: "expired" })
        .where(eq(listingsTable.id, id));
    }

    // Notify each seller
    for (const listing of expired) {
      const message =
        `⏰ Votre annonce AutoMoto *"${listing.title}"* a expiré et n'est plus visible.\n\n` +
        `Souhaitez-vous la renouveler ? Connectez-vous sur AutoMoto et cliquez sur « Renouveler » depuis votre espace compte.`;

      await sendWhatsAppMessage(listing.phone, message).catch((err) => {
        logger.warn({ err, listingId: listing.id }, "Failed to send expiry notification");
      });
    }
  } catch (err) {
    logger.error({ err }, "Listing expiry check failed");
  }
}

export function startExpiryChecker(): void {
  // Run once on startup (catches anything missed while server was down)
  runExpiryCheck();
  setInterval(runExpiryCheck, CHECK_INTERVAL_MS);
  logger.info("Listing expiry checker started (interval: 1h)");
}
