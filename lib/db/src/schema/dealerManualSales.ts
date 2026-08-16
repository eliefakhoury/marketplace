import { pgTable, serial, integer, text, date, timestamp } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { dealerStockTable } from "./dealerStock";

/** Direct vehicle sales entered manually (no marketplace listing involved). */
export const dealerManualSalesTable = pgTable("dealer_manual_sales", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  vehicle:   text("vehicle").notNull(),
  buyerName: text("buyer_name"),
  /** Identity document shown by the buyer (e.g. CNI, Passeport). */
  buyerIdType: text("buyer_id_type"),
  buyerIdNumber: text("buyer_id_number"),
  /** Specific sale conditions agreed with the buyer (pre-fills sale documents). */
  /** 'ttc' = VAT inclusive, 'ht' = VAT exclusive. */
  amountTaxMode: text("amount_tax_mode").notNull().default("ttc"),
  vehicleColor: text("vehicle_color"),
  vehicleMileage: integer("vehicle_mileage"),
  conditionsText: text("conditions_text"),
  /** Warranty granted on this sale, if any (pre-fills sale documents). */
  warrantyText: text("warranty_text"),
  amount:    integer("amount").notNull(),
  saleDate:  date("sale_date").notNull(),
  note:      text("note"),
  stockId:   integer("stock_id").references(() => dealerStockTable.id, { onDelete: "set null" }),
  /** Soft-cancel: the sale stays visible (struck through) and journaled, but is excluded from totals. */
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type DealerManualSale = typeof dealerManualSalesTable.$inferSelect;
