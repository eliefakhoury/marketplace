import { pgTable, serial, integer, text, timestamp, unique } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";

/**
 * Editable document templates per dealer:
 *  - kind 'invoice'  → sales invoice printed when a vehicle is sold
 *  - kind 'consent'  → consent / discharge (décharge) legal notice form
 * Bodies contain {{placeholder}} tokens filled at generation time.
 */
export const dealerDocTemplatesTable = pgTable("dealer_doc_templates", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  kind:      text("kind").notNull(),
  body:      text("body").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("uq_dealer_doc_templates").on(t.dealerId, t.kind),
]);

export type DealerDocTemplate       = typeof dealerDocTemplatesTable.$inferSelect;
export type InsertDealerDocTemplate = typeof dealerDocTemplatesTable.$inferInsert;
