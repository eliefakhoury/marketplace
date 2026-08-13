import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const searchAlertsTable = pgTable("search_alerts", {
  id:          serial("id").primaryKey(),
  userId:      integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  label:       text("label").notNull(),               // Human-readable summary shown in AccountPage
  vehicleType: text("vehicle_type"),
  make:        text("make"),
  model:       text("model"),
  condition:   text("condition"),
  fuelType:    text("fuel_type"),
  minPrice:    integer("min_price"),
  maxPrice:    integer("max_price"),
  minYear:     integer("min_year"),
  maxYear:     integer("max_year"),
  location:    text("location"),
  maxMileage:  integer("max_mileage"),
  q:           text("q"),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_search_alerts_user_id").on(t.userId),
]);

export type InsertSearchAlert = typeof searchAlertsTable.$inferInsert;
export type SearchAlert       = typeof searchAlertsTable.$inferSelect;
