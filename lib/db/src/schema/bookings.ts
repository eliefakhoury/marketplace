import { pgTable, serial, integer, text, timestamp, date, index } from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";
import { usersTable } from "./users";
import { dealersTable } from "./dealers";

export const bookingsTable = pgTable("bookings", {
  id:          serial("id").primaryKey(),
  listingId:   integer("listing_id").references(() => listingsTable.id, { onDelete: "cascade" }),
  dealerId:    integer("dealer_id").references(() => dealersTable.id, { onDelete: "cascade" }),
  buyerId:     integer("buyer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  sellerId:    integer("seller_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  status:      text("status").notNull().default("pending"), // pending | confirmed | cancelled
  proposedBy:    integer("proposed_by"), // user id of whoever proposed (null = buyer, legacy)
  note:          text("note"),
  sellerNote:    text("seller_note"),
  driverStaffId: integer("driver_staff_id"), // dealer_staff.id of the assigned driver (rental-with-driver only)
  pickupTime:    text("pickup_time"),         // e.g. "08:30" — pickup time confirmed by dealer
  driverStatus:  text("driver_status"),       // null | 'en_route'
  bookingKind:   text("booking_kind").notNull().default("visit"), // 'visit' | 'rental'
  rentalDays:    integer("rental_days"),      // rental only — number of days requested
  rentalMode:    text("rental_mode"),         // rental only — 'driver' | 'pickup' | 'delivery'
  rentalEndDate: date("rental_end_date"),     // rental only — scheduled_at date + rental_days
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_bookings_buyer_id").on(t.buyerId),
  index("idx_bookings_seller_id").on(t.sellerId),
  index("idx_bookings_listing_id").on(t.listingId),
]);

export type Booking        = typeof bookingsTable.$inferSelect;
export type InsertBooking  = typeof bookingsTable.$inferInsert;
