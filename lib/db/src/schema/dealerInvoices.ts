import { pgTable, serial, integer, text, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { listingsTable } from "./listings";
import { dealerManualSalesTable } from "./dealerManualSales";

/** Customer invoices issued by a dealer (Comptes → Facturation). */
export const dealerInvoicesTable = pgTable("dealer_invoices", {
  id:            serial("id").primaryKey(),
  dealerId:      integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  /** 'issued' = invoice the dealer sent (to collect); 'received' = supplier invoice to pay out. */
  direction:     text("direction").notNull().default("issued"),
  /** Human-readable invoice number, e.g. FAC-2026-0001 (unique per dealer). */
  number:        text("number").notNull(),
  customerName:  text("customer_name").notNull(),
  customerPhone: text("customer_phone"),
  label:         text("label").notNull(),
  /** Amount in whole XOF. */
  amount:        integer("amount").notNull(),
  issueDate:     text("issue_date").notNull(), // YYYY-MM-DD
  dueDate:       text("due_date").notNull(),   // YYYY-MM-DD
  status:        text("status").notNull().default("pending"), // pending | paid
  paidAt:        timestamp("paid_at", { withTimezone: true }),
  note:          text("note"),
  /** Optional photo/PDF of the invoice (object-storage path or https URL). */
  attachmentUrl: text("attachment_url"),
  /** Set when this issued invoice was generated from a vehicle sale — one per listing (idempotent). */
  listingId: integer("listing_id").unique().references(() => listingsTable.id, { onDelete: "set null" }),
  manualSaleId: integer("manual_sale_id").unique().references(() => dealerManualSalesTable.id, { onDelete: "set null" }),
  /** When the due-date reminder notification was sent (received invoices only). */
  reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  createdBy:     integer("created_by"),
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_dealer_invoices_dealer_issue").on(t.dealerId, t.issueDate),
  uniqueIndex("dealer_invoices_dealer_number_unique").on(t.dealerId, t.number),
]);

export type DealerInvoice = typeof dealerInvoicesTable.$inferSelect;
export type InsertDealerInvoice = typeof dealerInvoicesTable.$inferInsert;
