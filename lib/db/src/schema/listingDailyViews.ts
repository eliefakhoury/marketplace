import { pgTable, serial, integer, date } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { listingsTable } from "./listings";

export const listingDailyViewsTable = pgTable("listing_daily_views", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id")
    .notNull()
    .references(() => listingsTable.id, { onDelete: "cascade" }),
  date: date("date").notNull().default(sql`CURRENT_DATE`),
  views: integer("views").notNull().default(0),
});
