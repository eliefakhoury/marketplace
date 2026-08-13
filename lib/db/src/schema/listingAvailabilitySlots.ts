import { pgTable, serial, integer, date, time, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";

export const listingAvailabilitySlotsTable = pgTable("listing_availability_slots", {
  id:            serial("id").primaryKey(),
  listingId:     integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
  availableDate: date("available_date").notNull(),
  availableFrom: time("available_from").notNull().default("09:00"),
  availableTo:   time("available_to").notNull().default("18:00"),
  isBooked:      boolean("is_booked").notNull().default(false),
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_availability_slots_listing_id").on(t.listingId),
]);

export type ListingAvailabilitySlot       = typeof listingAvailabilitySlotsTable.$inferSelect;
export type InsertListingAvailabilitySlot = typeof listingAvailabilitySlotsTable.$inferInsert;
