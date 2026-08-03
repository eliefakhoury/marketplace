import { pgTable, serial, integer, timestamp, unique } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const conversationsTable = pgTable(
  "conversations",
  {
    id:            serial("id").primaryKey(),
    listingId:     integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
    buyerId:       integer("buyer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    sellerId:      integer("seller_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
    createdAt:     timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [unique().on(t.listingId, t.buyerId)], // one thread per (listing, buyer)
);

export type InsertConversation = typeof conversationsTable.$inferInsert;
export type Conversation       = typeof conversationsTable.$inferSelect;
