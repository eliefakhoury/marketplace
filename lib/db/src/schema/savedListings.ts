import { pgTable, serial, integer, timestamp, unique, index, text } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

export const savedListingsTable = pgTable(
  "saved_listings",
  {
    id:        serial("id").primaryKey(),
    userId:    integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    listingId: integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    folder:    text("folder"),
  },
  (t) => [
    unique().on(t.userId, t.listingId),
    // Support "which users saved this listing?" queries
    index("idx_saved_listings_listing_id").on(t.listingId),
  ],
);

export type SavedListing = typeof savedListingsTable.$inferSelect;
