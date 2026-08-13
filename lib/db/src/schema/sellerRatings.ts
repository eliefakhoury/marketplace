import { pgTable, serial, integer, text, timestamp, unique } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const sellerRatingsTable = pgTable("seller_ratings", {
  id:        serial("id").primaryKey(),
  sellerId:  integer("seller_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  buyerId:   integer("buyer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "set null" }),
  rating:    integer("rating").notNull(),   // 1–5
  comment:   text("comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("uniq_seller_buyer_listing_rating").on(t.sellerId, t.buyerId, t.listingId),
]);

export type InsertSellerRating = typeof sellerRatingsTable.$inferInsert;
export type SellerRating       = typeof sellerRatingsTable.$inferSelect;
