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
  /** Engine variant / trim level (e.g. "TDI 115ch", "GTI", "V6 3.0") */
  engineVariant: text("engine_variant"),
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
  /** JSON array of { price, changedAt } objects tracking price changes (last 10). */
  priceHistory: text("price_history"),
  /** Type d'annonce: 'sale' (vente), 'rental' (location), 'both' (vente ou location). */
  listingType: text('listing_type').notNull().default('sale'),
  /** Prix de location par jour en FCFA (applicable si listingType est 'rental' ou 'both'). */
  dailyRate: integer('daily_rate'),
  /** Rental: "true" when vehicle is offered with a driver */
  withDriver: text("with_driver"),
  /** Rental: JSON-encoded string[] of rental amenity keys (e.g. ["gps","baby_seat"]) */
  rentalAmenities: text("rental_amenities"),
  /** Rental: security deposit in XOF */
  rentalDeposit: integer("rental_deposit"),
  /** Rental: minimum rental duration in days */
  rentalMinDays: integer("rental_min_days"),
  /** SEO-friendly URL slug (e.g. "toyota-corolla-2020-42"). */
  slug: text("slug"),
  /** True when the seller is open to negotiating the price. */
  isNegotiable: boolean("is_negotiable").default(false),
  /** True when the seller has marked this listing as reserved (awaiting final payment/pickup). */
  isReserved: boolean("is_reserved").notNull().default(false),
  /** True when the seller wants to sell urgently. */
  isUrgent: boolean("is_urgent").notNull().default(false),
  /** Number of times this listing was shared via WhatsApp. */
  shareCount: integer("share_count").default(0),
  /** Number of times a buyer has contacted the seller via this listing. */
  contactCount: integer("contact_count").notNull().default(0),
  /** Body type of the vehicle (e.g. berline, suv, hatchback, break, cabriolet, coupe, monospace, pick-up, utilitaire). */
  bodyType: text("body_type"),
  /** Auto-computed deal badge: 'bonne_affaire' (>15% below avg) or 'tres_bonne_affaire' (>30% below avg). Updated every 6 h by the expiry checker. */
  dealBadge: text("deal_badge"),
  /** Vehicle Identification Number (17 chars). Used to prevent duplicate listings. */
  vin: text("vin"),
  /** Warranty / default sale conditions entered by the seller when listing the vehicle. */
  warrantyText: text("warranty_text"),
  /** Custom seller-defined tags shown on the listing (e.g. '1er propriétaire', 'Bien entretenu'). Max 5. */
  sellerTags: text("seller_tags").array().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  soldAt: timestamp('sold_at', { withTimezone: true }),
  /** Sale cancelled from Comptes: listing returned on sale; the sold row stays visible struck through. */
  saleCancelledAt: timestamp('sale_cancelled_at', { withTimezone: true }),
  saleCancelledBy: integer('sale_cancelled_by'),
  /** Actual negotiated final sale price; falls back to asking price when null. */
  soldPrice: integer('sold_price'),
  // Buyer captured at mark-sold time (optional; pre-fills sale documents)
  soldBuyerName: text('sold_buyer_name'),
  soldBuyerPhone: text('sold_buyer_phone'),
  soldBuyerIdType: text('sold_buyer_id_type'),
  soldBuyerIdNumber: text('sold_buyer_id_number'),
  lastBumpedAt: timestamp('last_bumped_at', { withTimezone: true }),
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
