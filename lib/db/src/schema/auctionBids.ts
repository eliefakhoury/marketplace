import { pgTable, serial, integer, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { auctionsTable } from "./auctions";

export const auctionBidsTable = pgTable("auction_bids", {
  id: serial("id").primaryKey(),
  auctionId: integer("auction_id").notNull().references(() => auctionsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  amount: integer("amount").notNull(),
  isAutoBid: boolean("is_auto_bid").notNull().default(false),
  maxAutoBid: integer("max_auto_bid"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("auction_bids_auction_id_idx").on(t.auctionId),
  index("auction_bids_user_id_idx").on(t.userId),
]);
