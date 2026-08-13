/**
 * Background job: auto-expires discount campaigns whose ends_at has passed.
 */
import { lt, and, eq } from "drizzle-orm";
import { db, discountCampaignsTable } from "@workspace/db";
import { logger } from "./logger";

const CHECK_INTERVAL_MS = 60 * 60 * 1000; // every hour

export async function checkCampaignExpiry(): Promise<void> {
  try {
    const result = await db
      .update(discountCampaignsTable)
      .set({ isActive: false })
      .where(
        and(
          eq(discountCampaignsTable.isActive, true),
          lt(discountCampaignsTable.endsAt, new Date()),
        ),
      )
      .returning({ id: discountCampaignsTable.id });

    if (result.length > 0) {
      logger.info({ count: result.length, ids: result.map(r => r.id) }, "Discount campaigns auto-expired");
    }
  } catch (err) {
    logger.error({ err }, "Failed to auto-expire discount campaigns");
  }
}

export function startCampaignExpiryChecker(): void {
  checkCampaignExpiry();
  setInterval(checkCampaignExpiry, CHECK_INTERVAL_MS);
  logger.info("Campaign expiry checker started (interval: 1h)");
}
