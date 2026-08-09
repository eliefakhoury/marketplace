import { pgTable, serial, text, integer, timestamp, index } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";

export const dealerCustomPagesTable = pgTable("dealer_custom_pages", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  title:     text("title").notNull(),
  content:   text("content"),
  slug:      text("slug").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index("dealer_custom_pages_dealer_id_idx").on(t.dealerId),
]);
