import { pgTable, integer } from "drizzle-orm/pg-core";

/** Admin-configurable publication fee per listing duration. */
export const listingFeesTable = pgTable("listing_fees", {
  durationDays: integer("duration_days").primaryKey(),
  priceXof: integer("price_xof").notNull().default(0),
});
