/**
 * @module repositories/user
 *
 * Data-access layer for the `users` table and related tables (device tokens,
 * blocks, reports).  Pure Drizzle queries only — no HTTP, no business logic.
 */
import { eq, and, gt, count, sql } from "drizzle-orm";
import { DEFAULT_NOTIFICATION_PREFS } from "../lib/notificationPrefs";
import {
  db,
  usersTable,
  listingsTable,
  deviceTokensTable,
  blocksTable,
  reportsTable,
  otpSessionsTable,
  referralsTable,
} from "@workspace/db";

// ── Reads ──────────────────────────────────────────────────────────────────────

/** Finds a single user by primary key.  Returns `undefined` when not found. */
export async function findUserById(
  id: number,
): Promise<typeof usersTable.$inferSelect | undefined> {
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, id))
    .limit(1);
  return user;
}

/** Finds a single user by E.164 phone number.  Returns `undefined` when not found. */
export async function findUserByPhone(
  phone: string,
): Promise<typeof usersTable.$inferSelect | undefined> {
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.phone, phone))
    .limit(1);
  return user;
}

// ── Writes ────────────────────────────────────────────────────────────────────

/** Generates a unique referral code for a new user based on their phone suffix. */
function generateReferralCode(phone: string): string {
  const suffix = phone.replace(/\D/g, "").slice(-3).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${suffix}${rand}`;
}

/**
 * Creates a new user with only their phone number.
 * Auto-generates a unique referral code and explicitly initializes
 * notification preferences so every new account is fully provisioned
 * (messaging, alerts, push) from the moment of registration.
 * All other columns use DB-level defaults.
 */
export async function createUser(
  phone: string,
): Promise<typeof usersTable.$inferSelect> {
  const referralCode = generateReferralCode(phone);
  const [user] = await db
    .insert(usersTable)
    .values({
      phone,
      referralCode,
      notificationPrefs: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
    })
    .returning();
  return user;
}

/** Finds a user by their referral code. */
export async function findUserByReferralCode(
  code: string,
): Promise<typeof usersTable.$inferSelect | undefined> {
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.referralCode, code))
    .limit(1);
  return user;
}

/**
 * Records a referral and increments the referrer's credits by 500.
 * Silently ignores if the referred user already has a referral row (UNIQUE constraint).
 */
export async function recordReferralAndCredit(
  referrerId: number,
  referredId: number,
): Promise<void> {
  // Insert referral row — ignore duplicate
  const inserted = await db
    .insert(referralsTable)
    .values({ referrerId, referredId, rewardGiven: true })
    .onConflictDoNothing()
    .returning();

  if (inserted.length > 0) {
    // Increment credits by 500 only when a new referral is recorded
    await db
      .update(usersTable)
      .set({ referralCredits: sql`referral_credits + 500` })
      .where(eq(usersTable.id, referrerId));
  }
}

/** Get all users referred by referrerId with their name and date. */
export async function getReferrals(
  referrerId: number,
): Promise<Array<{ id: number; name: string | null; createdAt: Date }>> {
  const rows = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      createdAt: referralsTable.createdAt,
    })
    .from(referralsTable)
    .innerJoin(usersTable, eq(usersTable.id, referralsTable.referredId))
    .where(eq(referralsTable.referrerId, referrerId))
    .orderBy(referralsTable.createdAt);
  return rows;
}

/**
 * Partially updates a user row.
 * Only keys explicitly present in `fields` are written to the SET clause.
 */
export async function updateUser(
  id: number,
  fields: Partial<typeof usersTable.$inferInsert>,
): Promise<typeof usersTable.$inferSelect> {
  const [updated] = await db
    .update(usersTable)
    .set(fields)
    .where(eq(usersTable.id, id))
    .returning();
  // Should never happen in practice (callers always have a valid authenticated
  // user ID), but guard against the case where the row was deleted mid-request.
  if (!updated) throw Object.assign(new Error(`User ${id} not found`), { status: 404 });
  return updated;
}

// ── Listings (public profile) ─────────────────────────────────────────────────

/**
 * Paginated list of **live** listings owned by `userId`.
 * Used by the public seller-profile endpoint.
 */
export async function findLiveListingsByUser(
  userId: number,
  page: number,
  limit: number,
) {
  const offset = (page - 1) * limit;
  const where  = and(eq(listingsTable.userId, userId), eq(listingsTable.status, "live"));

  const [items, [{ total }]] = await Promise.all([
    db.select().from(listingsTable).where(where).limit(limit).offset(offset),
    db.select({ total: count() }).from(listingsTable).where(where),
  ]);

  return { items, total: Number(total) };
}

// ── Device tokens ─────────────────────────────────────────────────────────────

/**
 * Upserts an Expo push token for a user.
 * If the token already exists for another user it is re-assigned — a device
 * should only ever be associated with the currently logged-in account.
 */
/**
 * Safe cast from a freeform client string to the `device_platform` enum.
 * Unknown values are coerced to `null` rather than causing a DB error.
 */
function toPlatformEnum(raw: string | null): "ios" | "android" | null {
  if (raw === "ios" || raw === "android") return raw;
  return null;
}

export async function upsertDeviceToken(
  userId: number,
  token: string,
  platform: string | null,
): Promise<void> {
  const p = toPlatformEnum(platform);
  await db
    .insert(deviceTokensTable)
    .values({ userId, token, platform: p })
    .onConflictDoUpdate({
      target: deviceTokensTable.token,
      set: { userId, platform: p },
    });
}

/**
 * Removes a push token, scoped to the requesting user to prevent IDOR deletion.
 */
export async function deleteDeviceToken(
  userId: number,
  token: string,
): Promise<void> {
  await db
    .delete(deviceTokensTable)
    .where(
      and(
        eq(deviceTokensTable.token, token),
        eq(deviceTokensTable.userId, userId),
      ),
    );
}

// ── Blocks ────────────────────────────────────────────────────────────────────

/** Creates a block relationship.  Silently ignores duplicate blocks. */
export async function blockUser(blockerId: number, blockedId: number): Promise<void> {
  await db
    .insert(blocksTable)
    .values({ blockerId, blockedId })
    .onConflictDoNothing();
}

/** Removes an existing block. */
export async function unblockUser(blockerId: number, blockedId: number): Promise<void> {
  await db
    .delete(blocksTable)
    .where(
      and(eq(blocksTable.blockerId, blockerId), eq(blocksTable.blockedId, blockedId)),
    );
}

/** Returns the list of users blocked by the given user, with basic profile info. */
export async function getBlockedUsers(
  blockerId: number,
): Promise<Array<{ id: number; name: string | null; phone: string }>> {
  const rows = await db
    .select({ id: usersTable.id, name: usersTable.name, phone: usersTable.phone })
    .from(blocksTable)
    .innerJoin(usersTable, eq(usersTable.id, blocksTable.blockedId))
    .where(eq(blocksTable.blockerId, blockerId));
  return rows;
}

/** Returns just the IDs of users blocked by the given user. Efficient for filtering. */
export async function getBlockedUserIds(blockerId: number): Promise<number[]> {
  const rows = await db
    .select({ blockedId: blocksTable.blockedId })
    .from(blocksTable)
    .where(eq(blocksTable.blockerId, blockerId));
  return rows.map(r => r.blockedId);
}

// ── Reports ───────────────────────────────────────────────────────────────────

/**
 * Records a report against a user.
 *
 * @param reporterId     - User filing the report.
 * @param reportedId     - User being reported.
 * @param reason         - Free-text description of the issue.
 * @param conversationId - Optional conversation context for the report.
 */
export async function reportUser(
  reporterId: number,
  reportedId: number,
  reason: string,
  conversationId?: number,
): Promise<void> {
  await db.insert(reportsTable).values({
    reporterId,
    reportedId,
    reason,
    ...(conversationId != null ? { conversationId } : {}),
  });
}

// ── Phone-change OTP ──────────────────────────────────────────────────────────

/**
 * Finds a valid (non-expired) OTP for the **new** phone number during a
 * phone-change flow.  Reuses the shared `otpSessionsTable`.
 */
export async function findValidPhoneChangeOtp(
  phone: string,
  otp: string,
  now: Date,
): Promise<typeof otpSessionsTable.$inferSelect | undefined> {
  const [record] = await db
    .select()
    .from(otpSessionsTable)
    .where(
      and(
        eq(otpSessionsTable.phone, phone),
        eq(otpSessionsTable.otp, otp.trim()),
        gt(otpSessionsTable.expiresAt, now),
      ),
    )
    .limit(1);
  return record;
}

/**
 * Deletes a phone-change OTP record by ID after successful verification.
 * Named differently from `deleteOtpById` in `auth.repository` to avoid
 * a barrel-export name collision.
 */
export async function deletePhoneChangeOtpById(id: number): Promise<void> {
  await db.delete(otpSessionsTable).where(eq(otpSessionsTable.id, id));
}
