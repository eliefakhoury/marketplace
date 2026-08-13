/**
 * Background job: after a listing has been live for ≥ 7 days without a
 * confirmation, send the seller a push + WhatsApp asking whether the vehicle
 * is still for sale.  Records the send time so we don't repeat daily.
 *
 * Re-sends every 7 days until the seller either confirms or removes the listing.
 */

import { and, eq, isNull, lte, or } from "drizzle-orm";
import { db, listingsTable, usersTable } from "@workspace/db";
import { sendWhatsAppMessage } from "./twilio";
import { sendPushToUser } from "./pushNotifications";
import { sendWebPushToUser } from "./webPush";
import { createNotification } from "./notifications";
import { logger } from "./logger";
import { parseNotifPrefs } from "./notificationPrefs";

const CHECK_INTERVAL_MS  = 60 * 60 * 1000; // run every hour
const LIVE_THRESHOLD_DAYS = 7;              // days live before first check
const RESEND_DAYS         = 7;              // re-ask every N days if no reply

async function runAvailabilityCheck(): Promise<void> {
  try {
    const now = new Date();
    const liveThreshold   = new Date(now.getTime() - LIVE_THRESHOLD_DAYS * 86_400_000);
    const resendThreshold = new Date(now.getTime() - RESEND_DAYS        * 86_400_000);

    // Live listings created > 7 days ago where we have never sent a check,
    // OR where we sent one > 7 days ago (and seller hasn't confirmed yet).
    const listings = await db
      .select({
        id:    listingsTable.id,
        title: listingsTable.title,
        userId: listingsTable.userId,
        phone: usersTable.phone,
        notificationPrefs: usersTable.notificationPrefs,
      })
      .from(listingsTable)
      .innerJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(
        and(
          eq(listingsTable.status, "live"),
          lte(listingsTable.createdAt, liveThreshold),
          or(
            isNull(listingsTable.availabilityCheckSentAt),
            lte(listingsTable.availabilityCheckSentAt, resendThreshold),
          ),
        ),
      );

    if (listings.length === 0) return;

    logger.info({ count: listings.length }, "Sending availability check notifications");

    for (const listing of listings) {
      // Atomically claim this listing before sending by updating availabilityCheckSentAt
      // only if it still matches the pre-read value (null or old timestamp).
      // This prevents duplicate sends when multiple API instances run concurrently.
      const [claimed] = await db
        .update(listingsTable)
        .set({ availabilityCheckSentAt: now })
        .where(
          and(
            eq(listingsTable.id, listing.id),
            eq(listingsTable.status, "live"),
            or(
              isNull(listingsTable.availabilityCheckSentAt),
              lte(listingsTable.availabilityCheckSentAt, resendThreshold),
            ),
          ),
        )
        .returning({ id: listingsTable.id });

      // Another worker already claimed this listing — skip
      if (!claimed) continue;

      const pushPayload = {
        title: "Votre véhicule est-il toujours à vendre ?",
        body:  `"${listing.title}" est en ligne depuis plus d'une semaine. Confirmez sa disponibilité.`,
        url:   "/account",
      };

      const whatsappMsg =
        `🔔 AutoMoto — Votre annonce *"${listing.title}"* est en ligne depuis plus d'une semaine.\n\n` +
        `Le véhicule est-il toujours disponible ?\n\n` +
        `➡️ Connectez-vous sur AutoMoto pour confirmer ou retirer l'annonce.`;

      const wantsPush = parseNotifPrefs(listing.notificationPrefs).availability;
      await Promise.all([
        // Always create in-app notification
        createNotification({
          userId: listing.userId,
          type:   "listing_approved",
          title:  "🔔 Votre véhicule est-il toujours à vendre ?",
          body:   `"${listing.title}" est en ligne depuis plus d'une semaine. Confirmez sa disponibilité.`,
          url:    "/account?tab=annonces",
        }).catch(err => logger.warn({ err, listingId: listing.id }, "in-app notif failed (availability check)")),
        wantsPush
          ? sendPushToUser(listing.userId, { ...pushPayload, data: { url: "/account" }, badge: 1 })
              .catch(err => logger.warn({ err, listingId: listing.id }, "expo push failed (availability check)"))
          : Promise.resolve(),
        wantsPush
          ? sendWebPushToUser(listing.userId, pushPayload)
              .catch(err => logger.warn({ err, listingId: listing.id }, "web push failed (availability check)"))
          : Promise.resolve(),
        sendWhatsAppMessage(listing.phone, whatsappMsg)
          .catch(err => logger.warn({ err, listingId: listing.id }, "whatsapp failed (availability check)")),
      ]);
    }
  } catch (err) {
    logger.error({ err }, "Listing availability check failed");
  }
}

export function startAvailabilityChecker(): void {
  runAvailabilityCheck();
  setInterval(runAvailabilityCheck, CHECK_INTERVAL_MS);
  logger.info("Listing availability checker started (interval: 1h)");
}

// Exported for integration testing — allows tests to trigger one check cycle
// without spinning up the full interval timer.
export { runAvailabilityCheck };
