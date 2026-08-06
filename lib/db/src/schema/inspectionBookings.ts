import { pgTable, serial, integer, varchar, timestamp, index } from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";

export const inspectionBookingsTable = pgTable("inspection_bookings", {
  id:        serial("id").primaryKey(),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "cascade" }),
  date:      varchar("date", { length: 10 }).notNull(), // YYYY-MM-DD
  timeSlot:  varchar("time_slot", { length: 5 }).notNull(), // HH:MM
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("idx_inspection_bookings_listing_id").on(t.listingId),
]);

export type InspectionBooking = typeof inspectionBookingsTable.$inferSelect;
export type InsertInspectionBooking = typeof inspectionBookingsTable.$inferInsert;
