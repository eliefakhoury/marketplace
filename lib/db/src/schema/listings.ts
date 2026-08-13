import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { dealersTable } from "./dealers";

export const vehicleTypeEnum = pgEnum("vehicle_type", ["car", "van", "motorbike", "ev"]);
export const conditionEnum = pgEnum("condition", ["new", "used"]);
export const fuelTypeEnum = pgEnum("fuel_type", ["essence", "diesel", "hybride", "electrique", "gpl", "autre"]);
export const listingStatusEnum = pgEnum("listing_status", ["pending", "live", "rejected", "expired", "sold"]);

export const listingsTable = pgTable("listings", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  dealerId: integer("dealer_id").references(() => dealersTable.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  make: text("make").notNull(),
  model: text("model").notNull(),
  year: integer("year").notNull(),
  price: integer("price").notNull(),
  minPrice: integer("min_price"),
  mileage: integer("mileage"),
  location: text("location").notNull(),
  vehicleType: vehicleTypeEnum("vehicle_type").notNull(),
  condition: conditionEnum("condition").notNull(),
  fuelType: fuelTypeEnum("fuel_type"),
  engineSize: text("engine_size"),
  color: text("color"),
  /** Boîte de vitesses: manual | automatic */
  transmission: text("transmission"),
  /** Number of doors (2, 3, 4, 5) */
  doors: integer("doors"),
  description: text("description"),
  images: text("images").array().notNull().default([]),
  features: text("features").array().notNull().default([]),
  paymentMethods: text("payment_methods").array().notNull().default([]),
  videoUrl: text("video_url"),
  expiresAt: timestamp("expires_at"),
  status: listingStatusEnum("status").notNull().default("pending"),
  isFeatured: boolean("is_featured").notNull().default(false),
  isTopCategory: boolean("is_top_category").notNull().default(false),
  featuredUntil: timestamp("featured_until"),
  views: integer("views").notNull().default(0),
  rejectionReason: text("rejection_reason"),
  /** Set when seller creates a price-drop offer; cleared when price rises back. */
  originalPrice: integer("original_price"),
  /** True once the seller has used their one-time price reduction this campaign. Never cleared. */
  priceReductionUsed: boolean("price_reduction_used").notNull().default(false),
  durationDays: integer("duration_days").notNull().default(30),
  expiryWarningSent: boolean("expiry_warning_sent").notNull().default(false),
  /** Set when the weekly "still available?" check notification is sent; cleared when seller confirms. */
  availabilityCheckSentAt: timestamp("availability_check_sent_at"),
  /** Radius in km for dealer broadcast; null = national (no limit). Set after dealer_radius payment completes. */
  dealerRadiusKm: integer("dealer_radius_km"),
  /** Dealer-assigned storefront display tag used to filter the catalog (e.g. 'new-arrival', 'limited-edition'). */
  storefrontTag: text("storefront_tag"),
  /** True when the vehicle is still under manufacturer or dealer warranty. */
  hasWarranty:         boolean("has_warranty").notNull().default(false),
  /** True when the seller is the vehicle's first and only owner. */
  firstOwner:          boolean("first_owner").notNull().default(false),
  /** True when the seller opted into the concierge (managed) service for this listing. */
  wantsManagedService: boolean("wants_managed_service").notNull().default(false),
  /** Admin user assigned to manage this listing when wantsManagedService is true. */
  managedByAdminId: integer("managed_by_admin_id").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_listings_user_id").on(t.userId),
  index("idx_listings_status").on(t.status),
  index("idx_listings_make").on(t.make),
  index("idx_listings_vehicle_type").on(t.vehicleType),
  // Most common homepage/search query: live listings sorted by newest
  index("idx_listings_status_created").on(t.status, t.createdAt),
  // Boost expiry checker scans featuredUntil
  index("idx_listings_featured_until").on(t.featuredUntil),
  index("idx_listings_managed_by_admin").on(t.managedByAdminId),
  // Dealer-associated listings lookup
  index("idx_listings_dealer_id").on(t.dealerId),
  // Dealer listing count/pages: WHERE dealer_id=? AND status='live' ORDER BY created_at DESC
  index("idx_listings_dealer_status_created").on(t.dealerId, t.status, t.createdAt),
]);

export type InsertListing = typeof listingsTable.$inferInsert;
export type Listing = typeof listingsTable.$inferSelect;
