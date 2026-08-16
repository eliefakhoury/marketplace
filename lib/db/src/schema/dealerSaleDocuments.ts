import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { listingsTable } from "./listings";
import { dealerManualSalesTable } from "./dealerManualSales";

/** Archived copy of each generated sale document (invoice/consent), append-only — every generation is a new immutable row. */
export const dealerSaleDocumentsTable = pgTable("dealer_sale_documents", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "cascade" }),
  manualSaleId: integer("manual_sale_id").references(() => dealerManualSalesTable.id, { onDelete: "cascade" }),
  kind:      text("kind").notNull(),
  number:    text("number"),
  content:   text("content").notNull(),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type DealerSaleDocument = typeof dealerSaleDocumentsTable.$inferSelect;
