import { pgTable, serial, text, integer, boolean, timestamp, pgEnum, index } from "drizzle-orm/pg-core";
// Note: acceptedPayments stored as text[] column added via ALTER TABLE migration
import { usersTable } from "./users";

export const dealerStatusEnum = pgEnum("dealer_status", ["pending", "approved", "rejected"]);
export const dealerPlanEnum = pgEnum("dealer_plan", ["basic", "premium"]);

export const dealersTable = pgTable("dealers", {
  id:                serial("id").primaryKey(),
  userId:            integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name:              text("name").notNull(),
  description:       text("description"),
  logoUrl:           text("logo_url"),
  /** VAT rate in percent used for HT/TVA/TTC breakdowns on accounting totals and invoices. */
  vatRate:           integer("vat_rate").notNull().default(18),
  coverUrl:          text("cover_url"),
  coverPhotos:       text("cover_photos").array().notNull().default([]),
  address:           text("address"),
  city:              text("city"),
  phone:             text("phone"),
  email:             text("email"),
  licenseNumber:     text("license_number"),
  openingHours:      text("opening_hours"),
  displayOptions:    text("display_options"),
  primaryColor:      text("primary_color"),
  secondaryColor:    text("secondary_color"),
  heroText:          text("hero_text"),
  tagline:           text("tagline"),
  ctaEnabled:        boolean("cta_enabled").notNull().default(false),
  ctaText:           text("cta_text"),
  ctaUrl:            text("cta_url"),
  ctaColor:          text("cta_color"),
  ctaShape:          text("cta_shape"),
  ctaSlideIndex:     integer("cta_slide_index").notNull().default(0),
  status:            dealerStatusEnum("status").notNull().default("pending"),
  plan:              dealerPlanEnum("plan").notNull().default("basic"),
  isFeatured:        boolean("is_featured").notNull().default(false),
  notifyNewListings: boolean("notify_new_listings").notNull().default(true),
  notifyRadiusKm:    integer("notify_radius_km"),
  branches:          text("branches"),  // JSON: Branch[] — serialised array of branch locations
  acceptedPayments:  text("accepted_payments").array().notNull().default([]),
  slug:              text("slug").unique(),
  foundingYear:      integer("founding_year"),         // Business founding year (e.g. 2018)
  whatsappNumber:    text("whatsapp_number"),           // Separate WhatsApp number (if different from phone)
  websiteUrl:        text("website_url"),                 // Dealer website URL
  storefrontViews:   integer("storefront_views").notNull().default(0), // Total storefront page views
  certificationLevel: text("certification_level").default("none"),
  /** Feature modules enabled by admin at onboarding time. */
  hasLocation:       boolean("has_location").notNull().default(false),
  createdAt:         timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_dealers_user_id").on(t.userId),
  index("idx_dealers_status").on(t.status),
  // Featured-dealers homepage query: WHERE status='approved' AND is_featured=true
  index("idx_dealers_status_featured").on(t.status, t.isFeatured),
  // Location-filtered dealer list: WHERE status='approved' AND city=?
  index("idx_dealers_status_city").on(t.status, t.city),
]);

export type InsertDealer = typeof dealersTable.$inferInsert;
export type Dealer = typeof dealersTable.$inferSelect;
