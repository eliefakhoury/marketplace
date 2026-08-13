import { pgTable, serial, integer, boolean, timestamp, pgEnum, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const auctionStatusEnum = pgEnum("auction_status", ["draft", "scheduled", "live", "ended", "cancelled"]);

export const auctionsTable = pgTable("auctions", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  startingBid: integer("starting_bid").notNull(),
  reservePrice: integer("reserve_price"),
  currentBid: integer("current_bid"),
  currentBidderId: integer("current_bidder_id").references(() => usersTable.id),
  incrementMin: integer("increment_min").notNull().default(50000),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  status: auctionStatusEnum("status").notNull().default("draft"),
  winnerId: integer("winner_id").references(() => usersTable.id),
  winnerNotifiedAt: timestamp("winner_notified_at", { withTimezone: true }),
  extensionCount: integer("extension_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("auctions_listing_id_idx").on(t.listingId),
  index("auctions_status_idx").on(t.status),
  index("auctions_ends_at_idx").on(t.endsAt),
  index("auctions_seller_id_idx").on(t.sellerId),
]);
