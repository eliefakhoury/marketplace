/**
 * @module repositories/user
 *
 * Data-access layer for the `users` table and related tables (device tokens,
 * blocks, reports).  Pure Drizzle queries only — no HTTP, no business logic.
 */
import { eq, and, gt, count } from "drizzle-orm";
import {
  db,
  usersTable,
  listingsTable,
  deviceTokensTable,
  blocksTable,
  reportsTable,
  otpSessionsTable,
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

/**
 * Creates a new user with only their phone number.
 * All other columns use DB-level defaults.
 */
export async function createUser(
  phone: string,
): Promise<typeof usersTable.$inferSelect> {
  const [user] = await db.insert(usersTable).values({ phone }).returning();
  return user;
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
