import { pgTable, serial, integer, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const carWantedAdsTable = pgTable("car_wanted_ads", {
  id:           serial("id").primaryKey(),
  userId:       integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  make:         text("make"),
  model:        text("model"),
  yearMin:      integer("year_min"),
  yearMax:      integer("year_max"),
  priceMax:     integer("price_max"),
  mileageMax:   integer("mileage_max"),
  fuelType:     text("fuel_type"),
  transmission: text("transmission"),
  bodyType:     text("body_type"),
  description:  text("description"),
  location:     text("location"),
  isActive:     boolean("is_active").notNull().default(true),
  createdAt:    timestamp("created_at", { withTimezone: true }).defaultNow(),
  expiresAt:    timestamp("expires_at", { withTimezone: true }),
});

export type InsertCarWantedAd = typeof carWantedAdsTable.$inferInsert;
export type CarWantedAd       = typeof carWantedAdsTable.$inferSelect;
