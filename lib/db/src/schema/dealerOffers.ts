import { pgTable, serial, integer, text, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";
import { dealersTable } from "./dealers";

export const dealerOfferStatusEnum = pgEnum("dealer_offer_status", ["pending", "accepted", "rejected"]);

export const dealerOffersTable = pgTable("dealer_offers", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id")
    .notNull()
    .references(() => listingsTable.id, { onDelete: "cascade" }),
  dealerId: integer("dealer_id")
    .notNull()
    .references(() => dealersTable.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  message: text("message"),
  status: dealerOfferStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type InsertDealerOffer = typeof dealerOffersTable.$inferInsert;
export type DealerOffer = typeof dealerOffersTable.$inferSelect;
