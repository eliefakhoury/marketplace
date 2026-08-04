import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  pgEnum,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { dealersTable } from "./dealers";

export const vehicleTypeEnum = pgEnum("vehicle_type", ["car", "van", "motorbike", "ev"]);
export const conditionEnum = pgEnum("condition", ["new", "used"]);
export const fuelTypeEnum = pgEnum("fuel_type", ["essence", "diesel", "hybride", "gpl", "autre"]);
export const listingStatusEnum = pgEnum("listing_status", ["pending", "live", "rejected", "expired", "sold"]);
export const listingTypeEnum = pgEnum("listing_type", ["fixed", "auction"]);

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
  durationDays: integer("duration_days").notNull().default(30),
  expiryWarningSent: boolean("expiry_warning_sent").notNull().default(false),
  /** Set when the weekly "still available?" check notification is sent; cleared when seller confirms. */
  availabilityCheckSentAt: timestamp("availability_check_sent_at"),
  /** Radius in km for dealer broadcast; null = national (no limit). Set after dealer_radius payment completes. */
  dealerRadiusKm: integer("dealer_radius_km"),
  /** "fixed" (default Buy Now) or "auction". */
  listingType: listingTypeEnum("listing_type").notNull().default("fixed"),
  /** Auction end datetime — only set when listingType = "auction". */
  auctionEndsAt: timestamp("auction_ends_at"),
  /** Seller's secret reserve price — never sent to non-owners. */
  reservePrice: integer("reserve_price"),
  /** Starting bid set by seller; buyers cannot bid below this. */
  startingBid: integer("starting_bid"),
  /** Cached highest bid amount — updated on every new bid. */
  currentBid: integer("current_bid"),
  /** Cached bid count — updated on every new bid. */
  bidCount: integer("bid_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type InsertListing = typeof listingsTable.$inferInsert;
export type Listing = typeof listingsTable.$inferSelect;
