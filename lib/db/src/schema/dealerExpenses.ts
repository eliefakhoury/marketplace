import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { dealerInvoicesTable } from "./dealerInvoices";
import { dealerStockTable } from "./dealerStock";

/**
 * Operational bookkeeping ledger for the dealer "Accounts" panel.
 * Amounts are integers in XOF (no cents).
 */
export const dealerExpensesTable = pgTable("dealer_expenses", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  /** vehicles | parts | paint | servicing | rent | cleaning | paper | wages | commissions | other */
  category:  text("category").notNull(),
  label:     text("label").notNull(),
  /** Amount in XOF */
  amount:    integer("amount").notNull(),
  /** YYYY-MM-DD accounting date */
  date:      text("date").notNull(),
  note:      text("note"),
  receiptUrl: text("receipt_url"),
  /** Set when auto-created by paying a received supplier invoice — row is then locked (managed via Facturation). */
  invoiceId: integer("invoice_id").unique().references(() => dealerInvoicesTable.id, { onDelete: "cascade" }),
  /** Optional link to a stock-ledger vehicle — tracks spend per vehicle before sale. */
  stockId:   integer("stock_id").references(() => dealerStockTable.id, { onDelete: "set null" }),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_dealer_expenses_dealer_date").on(t.dealerId, t.date),
]);

export type DealerExpense       = typeof dealerExpensesTable.$inferSelect;
export type InsertDealerExpense = typeof dealerExpensesTable.$inferInsert;
