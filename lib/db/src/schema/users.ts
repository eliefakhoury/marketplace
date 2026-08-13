import { pgTable, serial, text, boolean, timestamp, pgEnum, integer } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["user", "admin"]);

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  phone: text("phone").notNull().unique(),
  name: text("name"),
  email: text("email"),
  avatarUrl: text("avatar_url"),
  role: userRoleEnum("role").notNull().default("user"),
  isBanned: boolean("is_banned").notNull().default(false),
  identityVerifiedAt: timestamp("identity_verified_at"),
  verifiedName: text("verified_name"),
  smileJobId: text("smile_job_id"), // repurposed: stores IDAnalyzer transactionId
  verificationPendingReview: boolean("verification_pending_review").notNull().default(false),
  verificationReviewReason: text("verification_review_reason"),
  verifiedSelfieKey: text("verified_selfie_key"), // object-storage subpath for re-verification
  verifiedIdKey: text("verified_id_key"),          // object-storage subpath for re-verification
  phoneNameMatched: boolean("phone_name_matched"),         // null = not checked, true = matched, false = mismatch
  phoneNameCheckedAt: timestamp("phone_name_checked_at"),  // when the mobile registry was queried
  phoneRegisteredName: text("phone_registered_name"),      // name returned by mobile registry
  notificationPrefs: text("notification_prefs"),           // JSON: NotificationPrefs
  avgResponseHours: integer("avg_response_hours"),          // Running average of seller first-reply time in hours
  bio: text("bio"),
  contactHours: text("contact_hours"),
  referralCode: text("referral_code"),
  referralCredits: integer("referral_credits").default(0),
  vacationMode: boolean("vacation_mode").notNull().default(false),
  vacationMessage: text("vacation_message"),
  autoReplyEnabled: boolean("auto_reply_enabled").notNull().default(false),
  autoReplyMessage: text("auto_reply_message"),
  sellerTier: text("seller_tier").notNull().default("free"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type InsertUser = typeof usersTable.$inferInsert;
export type User = typeof usersTable.$inferSelect;
