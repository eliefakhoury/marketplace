/**
 * Push notification abstraction using Expo's push API.
 *
 * Graceful-degrade pattern: if the user has no device tokens registered
 * (mobile app not yet installed / not built yet) the call is a silent no-op.
 *
 * Expo handles the iOS APNs / Android FCM routing automatically — no
 * separate Firebase or Apple setup needed.
 *
 * Docs: https://docs.expo.dev/push-notifications/sending-notifications/
 */

import { eq } from "drizzle-orm";
import { db, deviceTokensTable } from "@workspace/db";
import { logger } from "./logger";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export interface PushPayload {
  title: string;
  body: string;
  /** deep-link/URL surfaced by web push and stored alongside the notification */
  url?: string;
  data?: Record<string, unknown>;
  /** badge count for iOS; omit to leave unchanged */
  badge?: number;
}

/** Send a push notification to all registered devices for a given user. */
export async function sendPushToUser(
  userId: number,
  payload: PushPayload,
): Promise<void> {
  const tokens = await db
    .select({ token: deviceTokensTable.token })
    .from(deviceTokensTable)
    .where(eq(deviceTokensTable.userId, userId));

  if (tokens.length === 0) {
    // Mobile app not installed / token not registered — silent skip
    logger.debug({ userId }, "push: no device tokens, skipping");
    return;
  }

  const messages = tokens.map(({ token }) => ({
    to: token,
    sound: "default" as const,
    title: payload.title,
    body: payload.body,
    data: payload.data ?? {},
    badge: payload.badge,
  }));

  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
      },
      body: JSON.stringify(messages),
    });

    if (!res.ok) {
      const text = await res.text();
      logger.warn({ userId, status: res.status, text }, "push: Expo API error");
      return;
    }

    const json = await res.json() as { data: Array<{ status: string; id?: string; message?: string }> };
    const failed = json.data.filter((r) => r.status !== "ok");
    if (failed.length > 0) {
      logger.warn({ userId, failed }, "push: some tokens rejected by Expo");
    } else {
      logger.info({ userId, count: tokens.length }, "push: notifications sent");
    }
  } catch (err) {
    logger.warn({ err, userId }, "push: failed to reach Expo API");
  }
}
