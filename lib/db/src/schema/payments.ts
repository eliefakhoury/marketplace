import { pgTable, serial, text, integer, timestamp, pgEnum, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const paymentTypeEnum = pgEnum("payment_type", [
  "listing_fee",
  "sponsored_banner",
  "top_category",
  "both_boosts",
  "dealer_radius",
  "inspection_fee",
]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "completed", "failed", "cancelled", "refunded"]);
export const mobileMoneyProviderEnum = pgEnum("mobile_money_provider", [
  "wave", "orange_money", "mtn_momo", "moov_money", "free_money", "airtel_money", "prepaid_visa",
]);

export const paymentsTable = pgTable("payments", {
  id:          serial("id").primaryKey(),
  userId:      integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  listingId:   integer("listing_id").references(() => listingsTable.id, { onDelete: "set null" }),
  type:        paymentTypeEnum("type").notNull(),
  amount:      integer("amount").notNull(),
  currency:    text("currency").notNull().default("XOF"),
  status:      paymentStatusEnum("status").notNull().default("pending"),
  reference:   text("reference"),
  /** Provider key (wave, orange_money, etc.) */
  provider:    mobileMoneyProviderEnum("provider"),
  /** Transaction ID returned by the aggregator */
  externalRef: text("external_ref"),
  /** Phone number used for mobile money payment */
  payerPhone:  text("payer_phone"),
  refundedAt:  timestamp("refunded_at"),
  updatedAt:   timestamp("updated_at").notNull().defaultNow(),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_payments_user_id").on(t.userId),
  index("idx_payments_listing_id").on(t.listingId),
  index("idx_payments_status").on(t.status),
  index("idx_payments_reference").on(t.reference),
  // Payment history page: WHERE user_id=? ORDER BY created_at DESC
  index("idx_payments_user_created").on(t.userId, t.createdAt),
  // Revenue aggregation by month: WHERE status='completed' AND created_at >= ?
  index("idx_payments_status_created").on(t.status, t.createdAt),
]);

export type InsertPayment = typeof paymentsTable.$inferInsert;
export type Payment = typeof paymentsTable.$inferSelect;
