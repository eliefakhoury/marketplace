import {
  pgTable,
  serial,
  integer,
  timestamp,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";
import { usersTable } from "./users";

export const auctionStatusEnum = pgEnum("auction_status", [
  "scheduled",
  "active",
  "ended",
  "cancelled",
]);

/**
 * An auction record is created alongside a listing when the seller chooses
 * the "enchère" listing type.  The listing itself is the source of truth for
 * title / photos / specs; this table carries only the auction mechanics.
 */
export const auctionsTable = pgTable(
  "auctions",
  {
    id:               serial("id").primaryKey(),
    listingId:        integer("listing_id").notNull().unique()
                        .references(() => listingsTable.id, { onDelete: "cascade" }),
    startPrice:       integer("start_price").notNull(),
    /** Hidden from buyers; auction ends without a winner if no bid meets this. */
    reservePrice:     integer("reserve_price"),
    startTime:        timestamp("start_time").notNull(),
    endTime:          timestamp("end_time").notNull(),
    status:           auctionStatusEnum("status").notNull().default("scheduled"),
    /** Cached from the highest bid row for fast reads. */
    currentBidAmount: integer("current_bid_amount"),
    bidCount:         integer("bid_count").notNull().default(0),
    winnerUserId:     integer("winner_user_id")
                        .references(() => usersTable.id, { onDelete: "set null" }),
  },
  (t) => [
    index("auctions_listing_id_idx").on(t.listingId),
    index("auctions_status_end_time_idx").on(t.status, t.endTime),
  ],
);

export const bidsTable = pgTable(
  "bids",
  {
    id:        serial("id").primaryKey(),
    auctionId: integer("auction_id").notNull()
                 .references(() => auctionsTable.id, { onDelete: "cascade" }),
    userId:    integer("user_id").notNull()
                 .references(() => usersTable.id, { onDelete: "cascade" }),
    amount:    integer("amount").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("bids_auction_id_idx").on(t.auctionId),
    index("bids_user_auction_idx").on(t.userId, t.auctionId),
  ],
);
