import { pgTable, serial, text, integer, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const paymentTypeEnum = pgEnum("payment_type", [
  "listing_fee",
  "sponsored_banner",
  "top_category",
]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "completed", "failed"]);

export const paymentsTable = pgTable("payments", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  listingId: integer("listing_id").references(() => listingsTable.id, {
    onDelete: "set null",
  }),
  type: paymentTypeEnum("type").notNull(),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull().default("XOF"),
  status: paymentStatusEnum("status").notNull().default("pending"),
  reference: text("reference"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type InsertPayment = typeof paymentsTable.$inferInsert;
export type Payment = typeof paymentsTable.$inferSelect;
