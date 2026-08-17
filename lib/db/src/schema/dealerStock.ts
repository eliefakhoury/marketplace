import { pgTable, serial, integer, real, text, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";
import { listingsTable } from "./listings";

/**
 * Live vehicle stock ledger for dealers. Two purposes: 'sale' and 'rental'
 * (separate Excel imports). Rows can be "married up" to a marketplace listing
 * (listing_id) — when that listing sells, the stock row flips to 'sold'.
 */
export const dealerStockTable = pgTable("dealer_stock", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  /** sale | rental */
  purpose:   text("purpose").notNull().default("sale"),
  /** Normalized: uppercase, no spaces */
  plate:     text("plate"),
  vin:       text("vin"),
  make:      text("make"),
  model:     text("model"),
  year:      integer("year"),
  color:     text("color"),
  /** new | used */
  condition: text("condition"),
  mileage:   integer("mileage"),
  /** Asking price in XOF (sale) */
  price:     integer("price"),
  /** Daily rate in XOF (rental) */
  dailyRate: integer("daily_rate"),
  /** True when rental includes a driver */
  withDriver: text("with_driver").notNull().default("false"),
  /** JSON-encoded string[] of rental amenity keys (e.g. ["gps","baby_seat","ac"]) */
  rentalAmenities: text("rental_amenities"),
  /** Security deposit amount in XOF */
  rentalDeposit: integer("rental_deposit"),
  /** Minimum rental duration in days */
  rentalMinDays: integer("rental_min_days"),
  /** JSON-encoded string[] of vehicle photo URLs for the rental fleet */
  rentalImages: text("rental_images"),
  note:      text("note"),
  /** dealer | client — 'client' = dépôt-vente (vehicle held on behalf of a client) */
  ownership: text("ownership").notNull().default("dealer"),
  /** Owner's name when ownership = 'client' */
  clientName: text("client_name"),
  /** Owner phone when ownership = client */
  clientPhone: text("client_phone"),
  /** Agreed dealer margin (percent of sale price) for depot-vente; prefills the commission at sale time */
  commissionPercent: real("commission_percent"),
  /** Price announced to the client-owner at sale time (client-facing; real sale price stays internal) */
  clientDeclaredPrice: integer("client_declared_price"),
  /** Weekly forecourt fee (XOF) the client-owner pays the dealership while the vehicle is on the lot */
  forecourtFeeWeekly: integer("forecourt_fee_weekly"),
  /** When the vehicle was sold — freezes forecourt-fee accrual */
  soldAt: timestamp("sold_at", { withTimezone: true }),
  /** Dealer commission (XOF) captured when a client-owned vehicle is sold; payout = sale amount − commission */
  saleCommission:  integer("sale_commission"),
  /** When the payout was handed to the client owner */
  clientSettledAt: timestamp("client_settled_at", { withTimezone: true }),
  clientSettledBy: integer("client_settled_by"),
  /** Acquisition cost in XOF — auto-books a "vehicles" expense on creation */
  purchasePrice: integer("purchase_price"),
  /** JSON-encoded string[] of option keys (e.g. ["aircon","gps"]) matching VEHICLE_OPTIONS in the marketplace */
  features:  text("features"),
  /** Branch/location id (from the dealer's branches JSON) where this vehicle is held; null = main/head office */
  branchId:  text("branch_id"),
  /** in_stock | listed | sold */
  status:    text("status").notNull().default("in_stock"),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "set null" }),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_dealer_stock_dealer_purpose").on(t.dealerId, t.purpose),
  uniqueIndex("uq_dealer_stock_plate").on(t.dealerId, t.plate),
]);

export type DealerStock       = typeof dealerStockTable.$inferSelect;
export type InsertDealerStock = typeof dealerStockTable.$inferInsert;

/** Weekly forecourt-fee payments recorded against a client-owned stock vehicle */
export const dealerStockFeePaymentsTable = pgTable("dealer_stock_fee_payments", {
  id:        serial("id").primaryKey(),
  dealerId:  integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  stockId:   integer("stock_id").notNull().references(() => dealerStockTable.id, { onDelete: "cascade" }),
  amount:    integer("amount").notNull(),
  /** ISO date (yyyy-mm-dd) the payment was made */
  paidDate:  text("paid_date").notNull(),
  /** cash (espèces en personne) | mobile_money (Orange/MTN/Wave...) */
  method:    text("method").notNull().default("cash"),
  note:      text("note"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_stock_fee_payments_stock").on(t.stockId),
]);
