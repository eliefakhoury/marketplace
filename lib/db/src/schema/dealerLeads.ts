import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { dealersTable } from "./dealers";

export const dealerLeadsTable = pgTable("dealer_leads", {
  id:              serial("id").primaryKey(),
  dealerId:        integer("dealer_id").notNull().references(() => dealersTable.id, { onDelete: "cascade" }),
  name:            text("name").notNull(),
  phone:           text("phone").notNull(),
  email:           text("email"),
  message:         text("message"),
  vehicleInterest: text("vehicle_interest"),
  preferredTime:   text("preferred_time"),
  status:          text("status").notNull().default("new"),
  createdAt:       timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type DealerLead = typeof dealerLeadsTable.$inferSelect;
export type InsertDealerLead = typeof dealerLeadsTable.$inferInsert;
