import { pgTable, serial, integer, text, timestamp, pgEnum, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const procurationStatusEnum = pgEnum("procuration_status", [
  "pending", // created, not yet sent to seller
  "sent",    // admin sent notification — seller can now sign
  "signed",  // seller has acknowledged and signed
]);

export const procurationsTable = pgTable("procurations", {
  id:        serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
  sellerId:  integer("seller_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  /** Admin who was assigned to this concierge case — may be null if no admin existed at creation. */
  adminId:   integer("admin_id").references(() => usersTable.id, { onDelete: "set null" }),
  status:    procurationStatusEnum("status").notNull().default("pending"),
  /** Timestamp when the admin sent the procuration to the seller. */
  sentAt:    timestamp("sent_at"),
  /** Timestamp when the seller signed. */
  signedAt:  timestamp("signed_at"),
  /** Full name the seller typed when signing — serves as electronic acknowledgment. */
  signedName: text("signed_name"),
  createdAt:  timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_procurations_listing_id").on(t.listingId),
  index("idx_procurations_seller_id").on(t.sellerId),
  index("idx_procurations_status").on(t.status),
  index("idx_procurations_admin_id").on(t.adminId),
]);

export type Procuration = typeof procurationsTable.$inferSelect;
export type InsertProcuration = typeof procurationsTable.$inferInsert;
