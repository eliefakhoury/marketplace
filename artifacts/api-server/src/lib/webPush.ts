/**
 * Web Push notification sender.
 *
 * Graceful-degrade: if VAPID keys are not set in the environment the call
 * is a no-op (same pattern as Twilio SMS in dev).
 *
 * Requires env vars: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
 * Optional:          VAPID_CONTACT  (mailto: or https: URL, defaults to a placeholder)
 */

import webpush from "web-push";
import { eq } from "drizzle-orm";
import { db, pushSubscriptionsTable, usersTable } from "@workspace/db";
import { logger } from "./logger";
import { parseNotifPrefs } from "./notificationPrefs";

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_CONTACT } = process.env;

let vapidConfigured = false;

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    VAPID_CONTACT ?? "mailto:admin@automoto.ci",
    VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY,
  );
  vapidConfigured = true;
} else {
  logger.warn("VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set — web push disabled");
}

export interface WebPushPayload {
  title: string;
  body: string;
  /** Relative or absolute URL to open on notification click */
  url?: string;
  icon?: string;
}

/** Send a web push notification to all subscribed browsers for a given user. */
export async function sendWebPushToUser(
  userId: number,
  payload: WebPushPayload,
): Promise<void> {
  if (!vapidConfigured) {
    logger.debug({ userId, payload }, "web-push: VAPID not configured, skipping");
    return;
  }

  // Check user's push_enabled preference — skip if explicitly disabled
  const [u] = await db
    .select({ notificationPrefs: usersTable.notificationPrefs })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const prefs = parseNotifPrefs(u?.notificationPrefs);
  if (prefs.push_enabled === false) {
    logger.debug({ userId }, "web-push: push_enabled=false, skipping");
    return;
  }

  const subs = await db
    .select()
    .from(pushSubscriptionsTable)
    .where(eq(pushSubscriptionsTable.userId, userId));

  if (subs.length === 0) {
    logger.debug({ userId }, "web-push: no subscriptions found, skipping");
    return;
  }

  const notification = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon ?? "/favicon.svg",
    url: payload.url ?? "/account",
  });

  const staleIds: number[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          notification,
        );
      } catch (err: any) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          // Subscription expired — clean up
          staleIds.push(sub.id);
        } else {
          logger.warn({ err, userId, endpoint: sub.endpoint }, "web-push: send error");
        }
      }
    }),
  );

  if (staleIds.length > 0) {
    await Promise.all(
      staleIds.map((id) =>
        db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, id)),
      ),
    );
    logger.info({ userId, staleIds }, "web-push: removed stale subscriptions");
  } else {
    logger.info({ userId, count: subs.length }, "web-push: notifications sent");
  }
}
