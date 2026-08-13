import { pgTable, integer, timestamp, primaryKey, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { auctionsTable } from "./auctions";

export const auctionWatchersTable = pgTable("auction_watchers", {
  auctionId: integer("auction_id").notNull().references(() => auctionsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.auctionId, t.userId] }),
  index("auction_watchers_auction_id_idx").on(t.auctionId),
]);
