/**
 * Background job: expires live listings whose expiresAt has passed,
 * then notifies the seller via WhatsApp + push notification.
 *
 * Also sends a 3-day advance warning (once) to give sellers time to renew.
 *
 * Also hard-deletes sold/expired listings older than 90 days to keep the DB clean.
 */
import { lt, and, isNotNull, eq, gte, lte, inArray, sql } from "drizzle-orm";
import { db, listingsTable, usersTable, siteSettingsTable } from "@workspace/db";
import { sendWhatsAppMessage } from "./twilio";
import { sendPushToUser } from "./pushNotifications";
import { createNotification } from "./notifications";
import { logger } from "./logger";
import { parseNotifPrefs } from "./notificationPrefs";
import { ObjectStorageService } from "./objectStorage";

const objectStorage = new ObjectStorageService();

const CHECK_INTERVAL_MS = 60 * 60 * 1000; // every hour
const WARNING_DAYS      = 3;              // send warning this many days before expiry

async function runExpiryCheck(): Promise<void> {
  try {
    const now = new Date();

    // ── 0. Auto-expire renewal discount campaign ──────────────────────────
    // If admin set an expiry date and it has passed, reset the discount to 0
    // so they don't have to remember to turn it off manually.
    const [expirySetting] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "renewal_discount_expires_at"))
      .limit(1);
    const expiresAt = expirySetting?.value ? new Date(expirySetting.value) : null;
    if (expiresAt && !isNaN(expiresAt.getTime()) && expiresAt <= now) {
      await db.insert(siteSettingsTable)
        .values({ key: "renewal_discount_percent", value: "0", updatedAt: new Date() })
        .onConflictDoUpdate({ target: siteSettingsTable.key, set: { value: "0", updatedAt: new Date() } });
      // Clear the expiry so subsequent runs don't repeat the log
      await db.insert(siteSettingsTable)
        .values({ key: "renewal_discount_expires_at", value: "", updatedAt: new Date() })
        .onConflictDoUpdate({ target: siteSettingsTable.key, set: { value: "", updatedAt: new Date() } });
      logger.info({ expiresAt }, "Renewal discount campaign auto-expired and reset to 0");
    }

    // ── 0. Expire boosts whose featuredUntil has passed ──────────────────
    const expiredBoosts = await db
      .select({ id: listingsTable.id, title: listingsTable.title, userId: listingsTable.userId, phone: usersTable.phone, notificationPrefs: usersTable.notificationPrefs })
      .from(listingsTable)
      .innerJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(and(
        eq(listingsTable.status, "live"),
        isNotNull(listingsTable.featuredUntil),
        lt(listingsTable.featuredUntil, now),
      ));

    if (expiredBoosts.length > 0) {
      logger.info({ count: expiredBoosts.length }, "Removing expired boosts");

      for (const listing of expiredBoosts) {
        await db.update(listingsTable)
          .set({ isFeatured: false, isTopCategory: false, featuredUntil: null })
          .where(eq(listingsTable.id, listing.id));

        const msg =
          `📢 Le boost de votre annonce AutoMoto *"${listing.title}"* est arrivé à expiration.\n\n` +
          `Votre annonce reste visible mais n'est plus mise en avant. Vous pouvez la booster à nouveau depuis votre espace vendeur.`;

        await sendWhatsAppMessage(listing.phone, msg).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to send boost-expiry WhatsApp"),
        );

        // Always create in-app notification for boost expiry
        createNotification({
          userId: listing.userId,
          type:   "listing_approved",
          title:  "📢 Boost expiré",
          body:   `La mise en avant de "${listing.title}" a pris fin. Boostez-la à nouveau pour plus de visibilité.`,
          url:    `/account?tab=annonces`,
        }).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to create boost-expiry notification"),
        );

        if (parseNotifPrefs(listing.notificationPrefs).boost_expiry) {
          await sendPushToUser(listing.userId, {
            title: "Boost expiré",
            body: `La mise en avant de "${listing.title}" a pris fin. Boostez-la à nouveau pour plus de visibilité.`,
            url: `/account?tab=annonces`,
            data: { screen: "Account", listingId: listing.id, action: "boost" },
          }).catch((err) =>
            logger.warn({ err, listingId: listing.id }, "Failed to send boost-expiry push"),
          );
        }
      }
    }

    // ── 0b. Warn about boosts expiring in the next ~24 h ─────────────────
    // Window [now+23h, now+24h) — with an hourly job each listing enters this
    // window exactly once, so no dedupe field is needed.
    const boostWarnFrom = new Date(now.getTime() + 23 * 60 * 60 * 1000);
    const boostWarnTo   = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const boostExpiringSoon = await db
      .select({ id: listingsTable.id, title: listingsTable.title, userId: listingsTable.userId, phone: usersTable.phone, featuredUntil: listingsTable.featuredUntil, notificationPrefs: usersTable.notificationPrefs })
      .from(listingsTable)
      .innerJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(and(
        eq(listingsTable.status, "live"),
        eq(listingsTable.isFeatured, true),
        isNotNull(listingsTable.featuredUntil),
        gte(listingsTable.featuredUntil, boostWarnFrom),
        lt(listingsTable.featuredUntil, boostWarnTo),
      ));

    if (boostExpiringSoon.length > 0) {
      logger.info({ count: boostExpiringSoon.length }, "Sending boost-expiry warnings (24 h advance)");

      for (const listing of boostExpiringSoon) {
        const hoursLeft = Math.round(
          (listing.featuredUntil!.getTime() - now.getTime()) / (60 * 60 * 1000),
        );

        const whatsappMsg =
          `⏰ Le boost de votre annonce AutoMoto *"${listing.title}"* expire dans environ *${hoursLeft}h*.\n\n` +
          `Renouvelez-le dès maintenant depuis votre espace vendeur pour rester en tête des résultats.`;

        await sendWhatsAppMessage(listing.phone, whatsappMsg).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to send boost-warning WhatsApp"),
        );

        // Always create in-app notification for boost warning
        createNotification({
          userId: listing.userId,
          type:   "listing_approved",
          title:  `⏰ Boost expire dans ~${hoursLeft}h`,
          body:   `"${listing.title}" — renouvelez votre mise en avant maintenant pour rester en tête des résultats.`,
          url:    `/sell/boost/${listing.id}`,
        }).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to create boost-warning notification"),
        );

        if (parseNotifPrefs(listing.notificationPrefs).boost_expiry) {
          await sendPushToUser(listing.userId, {
            title: "⏰ Boost expire bientôt",
            body: `"${listing.title}" — votre mise en avant expire dans ~${hoursLeft}h. Renouvelez-la maintenant.`,
            url: `/sell/boost/${listing.id}`,
            data: { screen: "Account", listingId: listing.id, action: "boost" },
          }).catch((err) =>
            logger.warn({ err, listingId: listing.id }, "Failed to send boost-warning push"),
          );
        }
      }
    }

    // ── 1. Expire listings whose time has passed ──────────────────────────
    const expired = await db
      .select({ id: listingsTable.id, title: listingsTable.title, userId: listingsTable.userId, phone: usersTable.phone, notificationPrefs: usersTable.notificationPrefs })
      .from(listingsTable)
      .innerJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(and(
        eq(listingsTable.status, "live"),
        isNotNull(listingsTable.expiresAt),
        lt(listingsTable.expiresAt, now),
      ));

    if (expired.length > 0) {
      logger.info({ count: expired.length }, "Expiring listings");

      for (const listing of expired) {
        await db.update(listingsTable)
          .set({ status: "expired" })
          .where(eq(listingsTable.id, listing.id));

        const msg =
          `⏰ Votre annonce AutoMoto *"${listing.title}"* a expiré et n'est plus visible.\n\n` +
          `Souhaitez-vous la renouveler ? Connectez-vous sur AutoMoto et cliquez sur « Renouveler ».`;

        await sendWhatsAppMessage(listing.phone, msg).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to send expiry WhatsApp"),
        );

        // Always create in-app notification for expiry
        createNotification({
          userId: listing.userId,
          type:   "listing_approved", // generic status-change type
          title:  "⏰ Annonce expirée",
          body:   `Votre annonce "${listing.title}" n'est plus visible. Renouvelez-la maintenant.`,
          url:    `/account?tab=annonces`,
        }).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to create expiry notification"),
        );

        if (parseNotifPrefs(listing.notificationPrefs).listing_expiry) {
          await sendPushToUser(listing.userId, {
            title: "Annonce expirée",
            body: `Votre annonce "${listing.title}" n'est plus visible. Renouvelez-la maintenant.`,
            url: `/account?tab=annonces`,
            data: { screen: "Account", listingId: listing.id, action: "renew" },
            badge: 1,
          }).catch((err) =>
            logger.warn({ err, listingId: listing.id }, "Failed to send expiry push"),
          );
        }
      }
    }

    // ── 2. Send advance warning for listings expiring in ≤ WARNING_DAYS ──
    const warningCutoff = new Date(now.getTime() + WARNING_DAYS * 24 * 60 * 60 * 1000);

    const expiringSoon = await db
      .select({ id: listingsTable.id, title: listingsTable.title, userId: listingsTable.userId, phone: usersTable.phone, expiresAt: listingsTable.expiresAt, notificationPrefs: usersTable.notificationPrefs })
      .from(listingsTable)
      .innerJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(and(
        eq(listingsTable.status, "live"),
        eq(listingsTable.expiryWarningSent, false),
        isNotNull(listingsTable.expiresAt),
        gte(listingsTable.expiresAt, now),
        lte(listingsTable.expiresAt, warningCutoff),
      ));

    if (expiringSoon.length > 0) {
      logger.info({ count: expiringSoon.length }, "Sending expiry warnings");

      for (const listing of expiringSoon) {
        const daysLeft = Math.ceil(
          (listing.expiresAt!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000),
        );
        const dayWord = daysLeft <= 1 ? "demain" : `dans ${daysLeft} jours`;

        const msg =
          `⚠️ Votre annonce AutoMoto *"${listing.title}"* expire *${dayWord}*.\n\n` +
          `Renouvelez-la dès maintenant pour rester visible.`;

        await sendWhatsAppMessage(listing.phone, msg).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to send warning WhatsApp"),
        );

        // Always create in-app notification for expiry warning
        createNotification({
          userId: listing.userId,
          type:   "listing_approved", // generic status-change type
          title:  `⚠️ Annonce expire ${dayWord}`,
          body:   `"${listing.title}" — pensez à la renouveler avant qu'elle disparaisse.`,
          url:    `/account?tab=annonces`,
        }).catch((err) =>
          logger.warn({ err, listingId: listing.id }, "Failed to create expiry warning notification"),
        );

        if (parseNotifPrefs(listing.notificationPrefs).listing_expiry) {
          await sendPushToUser(listing.userId, {
            title: `Annonce expire ${dayWord}`,
            body: `"${listing.title}" — pensez à la renouveler avant qu'elle disparaisse.`,
            url: `/account?tab=annonces`,
            data: { screen: "Account", listingId: listing.id, action: "renew" },
          }).catch((err) =>
            logger.warn({ err, listingId: listing.id }, "Failed to send warning push"),
          );
        }

        // Mark warning sent so we don't repeat it every hour
        await db.update(listingsTable)
          .set({ expiryWarningSent: true })
          .where(eq(listingsTable.id, listing.id));
      }
    }
    // ── 3. Hard-delete stale listings to keep the DB clean ───────────────
    //   • expired → 90-day window starts from expiresAt, so sellers keep the
    //               full renewal window before the listing is permanently gone.
    //   • sold    → 90-day window starts from createdAt (can't be reactivated).
    //
    // Images are fetched BEFORE the DB delete so we can clean up object
    // storage. DB FK cascades handle all relational cleanup automatically.
    const purgeThreshold = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

    const [purgedExpired, purgedSold] = await Promise.all([
      db.delete(listingsTable)
        .where(and(
          eq(listingsTable.status, "expired"),
          isNotNull(listingsTable.expiresAt),
          lt(listingsTable.expiresAt, purgeThreshold),
        ))
        .returning({ id: listingsTable.id, images: listingsTable.images }),

      db.delete(listingsTable)
        .where(and(
          eq(listingsTable.status, "sold"),
          lt(listingsTable.createdAt, purgeThreshold),
        ))
        .returning({ id: listingsTable.id, images: listingsTable.images }),
    ]);

    const totalPurged = purgedExpired.length + purgedSold.length;
    if (totalPurged > 0) {
      logger.info({ purgedExpired: purgedExpired.length, purgedSold: purgedSold.length }, "Purged old sold/expired listings");

      // Purge storage images for all hard-deleted listings (best-effort).
      const allPurged = [...purgedExpired, ...purgedSold];
      await Promise.allSettled(
        allPurged.flatMap(({ id, images }) =>
          (images as string[] ?? [])
            .filter((url: string) => url.startsWith(`/api/storage/objects/listings/${id}/`))
            .map(async (url: string) => {
              try {
                await objectStorage.deleteObjectEntity(url.replace("/api/storage", ""));
              } catch (err) {
                logger.warn({ err, url, listingId: id }, "Failed to purge listing image from storage during expiry cleanup");
              }
            }),
        ),
      );
    }
  } catch (err) {
    logger.error({ err }, "Listing expiry check failed");
  }
}

const DEAL_BADGE_INTERVAL_MS = 6 * 60 * 60 * 1000; // every 6 hours

/**
 * Computes deal badges for all live listings.
 * Groups listings by make, computes avg price per make (within ±2 years of each listing),
 * then labels listings that are significantly below the market average.
 *
 * - 'tres_bonne_affaire' : price < avgPrice * 0.70  (>30% below market)
 * - 'bonne_affaire'      : price < avgPrice * 0.85  (>15% below market)
 * - null                 : price >= avgPrice * 0.85  (at or near market)
 */
async function updateDealBadges(): Promise<void> {
  try {
    // Use a single SQL statement to update all live listings in one pass.
    // For each listing, the subquery computes the average price of other live
    // listings with the same make and a year within ±2 years.
    await db.execute(sql`
      UPDATE listings AS l
      SET deal_badge = CASE
        WHEN l.price < (
          SELECT AVG(l2.price)
          FROM listings l2
          WHERE l2.make = l.make
            AND l2.status = 'live'
            AND l2.id != l.id
            AND ABS(l2.year - l.year) <= 2
        ) * 0.70 THEN 'tres_bonne_affaire'
        WHEN l.price < (
          SELECT AVG(l2.price)
          FROM listings l2
          WHERE l2.make = l.make
            AND l2.status = 'live'
            AND l2.id != l.id
            AND ABS(l2.year - l.year) <= 2
        ) * 0.85 THEN 'bonne_affaire'
        ELSE NULL
      END
      WHERE l.status = 'live'
    `);
    logger.info("Deal badges updated");
  } catch (err) {
    logger.error({ err }, "Failed to update deal badges");
  }
}

export function startExpiryChecker(): void {
  runExpiryCheck();
  setInterval(runExpiryCheck, CHECK_INTERVAL_MS);
  logger.info("Listing expiry checker started (interval: 1h)");

  // Run deal badge update immediately then every 6 hours
  updateDealBadges();
  setInterval(updateDealBadges, DEAL_BADGE_INTERVAL_MS);
  logger.info("Deal badge updater started (interval: 6h)");
}
