import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { listingsTable } from "./listings";
import { usersTable } from "./users";

export const listingInspectionRequestsTable = pgTable("listing_inspection_requests", {
  id:          serial("id").primaryKey(),
  listingId:   integer("listing_id").references(() => listingsTable.id, { onDelete: "cascade" }),
  requesterId: integer("requester_id").references(() => usersTable.id),
  message:     text("message"),
  status:      text("status").notNull().default("pending"),
  createdAt:   timestamp("created_at").defaultNow().notNull(),
});

export type ListingInspectionRequest = typeof listingInspectionRequestsTable.$inferSelect;
export type InsertListingInspectionRequest = typeof listingInspectionRequestsTable.$inferInsert;
