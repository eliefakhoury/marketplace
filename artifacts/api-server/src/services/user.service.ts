/**
 * @module services/user
 *
 * Business logic for user-profile operations: profile updates, phone changes,
 * mobile-registry name verification, and device-token management.
 *
 * This service has no Express dependency and can be tested in isolation.
 */
import { logger } from "../lib/logger";
import { checkMobileNameMatch } from "../lib/mobileRegistry";
import {
  updateUser,
  findUserByPhone,
  upsertDeviceToken,
  deleteDeviceToken,
  blockUser,
  unblockUser,
  reportUser,
  findValidPhoneChangeOtp,
  deletePhoneChangeOtpById,
  findLiveListingsByUser,
  getBlockedUsers,
} from "../repositories/user.repository";
import type { usersTable } from "@workspace/db";

/** Mutable profile fields a user may update on their own account. */
export interface ProfileUpdateFields {
  name?:            string;
  email?:           string;
  avatarUrl?:       string;
  bio?:             string;
  contactHours?:    string;
  vacationMode?:      boolean;
  vacationMessage?:   string;
  autoReplyEnabled?:  boolean;
  autoReplyMessage?:  string;
}

// ── Profile ───────────────────────────────────────────────────────────────────

/**
 * Updates mutable profile fields.
 * Only keys that are present (non-undefined) in `fields` are written.
 */
export async function updateProfile(
  userId: number,
  fields: ProfileUpdateFields,
): Promise<typeof usersTable.$inferSelect> {
  return updateUser(userId, {
    ...(fields.name             !== undefined ? { name: fields.name }                         : {}),
    ...(fields.email            !== undefined ? { email: fields.email }                       : {}),
    ...(fields.avatarUrl        !== undefined ? { avatarUrl: fields.avatarUrl }               : {}),
    ...(fields.bio              !== undefined ? { bio: fields.bio }                           : {}),
    ...(fields.contactHours     !== undefined ? { contactHours: fields.contactHours }         : {}),
    ...(fields.vacationMode      !== undefined ? { vacationMode: fields.vacationMode }           : {}),
    ...(fields.vacationMessage   !== undefined ? { vacationMessage: fields.vacationMessage }     : {}),
    ...(fields.autoReplyEnabled  !== undefined ? { autoReplyEnabled: fields.autoReplyEnabled }   : {}),
    ...(fields.autoReplyMessage  !== undefined ? { autoReplyMessage: fields.autoReplyMessage }   : {}),
  });
}

// ── Mobile-name verification ──────────────────────────────────────────────────

/**
 * Saves the user's display name and asynchronously validates it against the
 * mobile-number registry.
 *
 * The registry check is non-blocking: the name is persisted immediately so the
 * user is never stuck in a name-less state if the check times out.  The match
 * result is stored for admin review but never blocks sign-up.
 *
 * @returns Registry check result — `skipped` when the registry is unavailable.
 */
export async function verifyAndSaveName(
  userId: number,
  phone:  string,
  name:   string,
): Promise<{ matched: boolean | null; registeredName: string | null; skipped: boolean }> {
  // 1. Persist name immediately — errors must never block the user.
  await updateUser(userId, { name });

  // 2. Run registry check (errors caught internally inside checkMobileNameMatch).
  const result = await checkMobileNameMatch(phone, name);

  // 3. Persist result best-effort — failure is non-fatal.
  try {
    await updateUser(userId, {
      phoneNameMatched:    result.skipped ? null : result.matched,
      phoneNameCheckedAt:  result.skipped ? null : new Date(),
      phoneRegisteredName: result.registeredName ?? null,
    });
  } catch (err) {
    logger.warn({ err, userId }, "Failed to persist mobile name check result");
  }

  logger.info(
    { userId, matched: result.matched, skipped: result.skipped },
    "Mobile name verification completed",
  );

  return {
    matched:        result.matched ?? null,
    registeredName: result.registeredName ?? null,
    skipped:        result.skipped ?? false,
  };
}

// ── Phone change ──────────────────────────────────────────────────────────────

/**
 * Orchestrates the phone-change flow:
 * 1. Ensures the new number is not already in use.
 * 2. Verifies the OTP sent to the new number.
 * 3. Optionally validates ownership via the mobile registry (non-blocking
 *    when the user has no verified name on file).
 * 4. Updates the phone and resets identity-verification fields.
 *
 * @throws Structured errors with a `.status` property for HTTP response codes.
 */
export async function changePhone(
  user:     typeof usersTable.$inferSelect,
  newPhone: string,
  otp:      string,
): Promise<void> {
  if (newPhone === user.phone) {
    throw Object.assign(new Error("Identical phone"), { status: 400 });
  }

  const existing = await findUserByPhone(newPhone);
  if (existing) {
    throw Object.assign(new Error("Phone already in use"), { status: 409 });
  }

  const now    = new Date();
  const record = await findValidPhoneChangeOtp(newPhone, otp, now);
  if (!record) {
    throw Object.assign(new Error("Invalid or expired OTP"), { status: 401 });
  }
  await deletePhoneChangeOtpById(record.id);

  // Mobile-registry check — only enforced when a verified name is on file.
  const nameOnFile = user.name ?? "";
  if (nameOnFile) {
    const registryResult = await checkMobileNameMatch(newPhone, nameOnFile);
    if (!registryResult.skipped && !registryResult.matched) {
      logger.warn(
        { userId: user.id, newPhone, registeredName: registryResult.registeredName },
        "Phone change blocked — new number not registered to same name",
      );
      const hint = registryResult.registeredName
        ? ` Nom trouvé : ${registryResult.registeredName}.`
        : "";
      throw Object.assign(
        new Error(
          `Le numéro ${newPhone} n'est pas enregistré au nom « ${nameOnFile} ».${hint}`,
        ),
        { status: 422 },
      );
    }
  }

  // Commit the phone change and reset identity verification.
  await updateUser(user.id, {
    phone:                     newPhone,
    identityVerifiedAt:        null,
    verificationPendingReview: false,
    verificationReviewReason:  null,
    phoneNameMatched:          null,
    phoneNameCheckedAt:        null,
    phoneRegisteredName:       null,
  });

  // Log userId only — phone numbers are PII and must not appear in log streams.
  logger.info({ userId: user.id }, "User changed phone number");
}

// ── Device tokens ─────────────────────────────────────────────────────────────

/** Registers or re-assigns a mobile Expo push token to the current user. */
export async function registerDeviceToken(
  userId:   number,
  token:    string,
  platform: string | null,
): Promise<void> {
  await upsertDeviceToken(userId, token, platform);
}

/** Unregisters a mobile push token (called on logout). */
export async function unregisterDeviceToken(userId: number, token: string): Promise<void> {
  await deleteDeviceToken(userId, token);
}

// ── Social ────────────────────────────────────────────────────────────────────

/** Blocks a target user.  Silently ignores an already-existing block. */
export async function blockUserById(blockerId: number, targetId: number): Promise<void> {
  await blockUser(blockerId, targetId);
}

/** Removes an existing block. */
export async function unblockUserById(blockerId: number, targetId: number): Promise<void> {
  await unblockUser(blockerId, targetId);
}

/** Returns the list of users blocked by the requester. */
export async function getBlockedUsersList(
  blockerId: number,
): Promise<Array<{ id: number; name: string | null; phone: string }>> {
  return getBlockedUsers(blockerId);
}

/**
 * Files a report against a user.
 *
 * @param conversationId - Optional: the conversation where the offending content appeared.
 */
export async function reportUserById(
  reporterId:      number,
  targetId:        number,
  reason:          string,
  conversationId?: number,
): Promise<void> {
  await reportUser(reporterId, targetId, reason, conversationId);
}

/** Returns paginated live listings for a public user profile. */
export async function getPublicListings(userId: number, page: number, limit: number) {
  return findLiveListingsByUser(userId, page, limit);
}
