import { pgTable, serial, integer, timestamp, unique, index } from "drizzle-orm/pg-core";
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
  (t) => [
    unique().on(t.listingId, t.buyerId), // one thread per (listing, buyer)
    index("idx_conversations_listing_id").on(t.listingId),
    index("idx_conversations_buyer_id").on(t.buyerId),
    index("idx_conversations_seller_id").on(t.sellerId),
    index("idx_conversations_last_message_at").on(t.lastMessageAt),
  ],
);

export type InsertConversation = typeof conversationsTable.$inferInsert;
export type Conversation = typeof conversationsTable.$inferSelect;
