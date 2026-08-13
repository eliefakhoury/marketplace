import { pgTable, serial, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";

export const discountCampaignsTable = pgTable("discount_campaigns", {
  id:          serial("id").primaryKey(),
  code:        text("code").notNull().unique(),
  type:        text("type").notNull().default("renewal"),
  discountPct: integer("discount_pct").notNull().default(20),
  startsAt:    timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
  endsAt:      timestamp("ends_at",   { withTimezone: true }).notNull(),
  isActive:    boolean("is_active").notNull().default(true),
  createdAt:   timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type DiscountCampaign       = typeof discountCampaignsTable.$inferSelect;
export type InsertDiscountCampaign = typeof discountCampaignsTable.$inferInsert;
