/**
 * @module routes/listings
 *
 * Thin route registrations for listing endpoints.
 * All business logic lives in `controllers/listing.controller.ts`.
 *
 * Route ordering matters here — specific paths (/featured, /my, /saved,
 * /summary, /makes, /broadcast) MUST be registered before the wildcard
 * /:listingId route to avoid Express matching them as IDs.
 */
import { Router, type IRouter } from "express";
import rateLimit from "express-rate-limit";
import { ipKeyGenerator } from "express-rate-limit";
import { eq } from "drizzle-orm";
import { count } from "drizzle-orm";
import { db, listingsTable, savedListingsTable, conversationsTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import {
  handleGetListingFees,
  handleGetFeaturedListings,
  handleGetRecentListings,
  handleGetListingsSummary,
  handleGetMakes,
  handleGetModels,
  handleGetSavedListings,
  handleGetMyListings,
  handleGetBroadcastListings,
  handleBrowseListings,
  handleGetListing,
  handleCreateListing,
  handleBatchListings,
  handleDuplicateListing,
  handleUpdateListing,
  handleDeleteListing,
  handleMarkSold,
  handleRenewListing,
  handleSetOffer,
  handleAddImage,
  handleSaveListing,
  handleUnsaveListing,
  handleConfirmAvailable,
  handleRecordView,
} from "../controllers/listing.controller";

const router: IRouter = Router();

// ── Public reads (order: specific before wildcard) ────────────────────────────

router.get("/listing-fees",        handleGetListingFees);
router.get("/listings/featured",   handleGetFeaturedListings);
router.get("/listings/recent",     handleGetRecentListings);
router.get("/listings/summary",    handleGetListingsSummary);
router.get("/listings/makes",      handleGetMakes);
router.get("/listings/models",     handleGetModels);

// ── Authenticated reads (specific paths before wildcard) ──────────────────────

router.get("/listings/batch",                   handleBatchListings);
router.get("/listings/saved",      requireAuth, handleGetSavedListings);
router.get("/listings/my",         requireAuth, handleGetMyListings);
router.get("/listings/broadcast",  requireAuth, handleGetBroadcastListings);

// ── General browse + single listing (wildcard last) ───────────────────────────

router.get("/listings",            handleBrowseListings);
router.get("/listings/:listingId/stats", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId, views: listingsTable.views })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Not found" }); return; }
  if (listing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  const [savedCount, convCount] = await Promise.all([
    db.select({ cnt: count() }).from(savedListingsTable).where(eq(savedListingsTable.listingId, listingId)),
    db.select({ cnt: count() }).from(conversationsTable).where(eq(conversationsTable.listingId, listingId)),
  ]);

  res.json({ listingId, views: listing.views ?? 0, savedCount: Number(savedCount[0]?.cnt ?? 0), conversationCount: Number(convCount[0]?.cnt ?? 0) });
});
router.get("/listings/:listingId", handleGetListing);

// ── Mutations ─────────────────────────────────────────────────────────────────

// Rate limit: max 10 new listings per user per day (prevents spam)
const createListingRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => {
    const user = (req as AuthenticatedRequest).user;
    return user ? `user:${user.id}` : ipKeyGenerator(req.ip ?? "");
  },
  handler: (_req, res) => {
    res.status(429).json({ error: "Vous avez publié trop d'annonces aujourd'hui. Réessayez demain." });
  },
  skip: (req) => (req as AuthenticatedRequest).user?.role === "admin",
});

router.post("/listings/:listingId/duplicate",         requireAuth, handleDuplicateListing);
router.post("/listings",                              requireAuth, createListingRateLimit, handleCreateListing);
router.patch("/listings/:listingId",                  requireAuth, handleUpdateListing);
router.delete("/listings/:listingId",                 requireAuth, handleDeleteListing);
router.post("/listings/:listingId/sold",              requireAuth, handleMarkSold);
router.post("/listings/:listingId/renew",             requireAuth, handleRenewListing);
router.post("/listings/:listingId/offer",             requireAuth, handleSetOffer);
router.post("/listings/:listingId/images",            requireAuth, handleAddImage);
router.put("/listings/:listingId/save",               requireAuth, handleSaveListing);
router.delete("/listings/:listingId/save",            requireAuth, handleUnsaveListing);
router.post("/listings/:listingId/confirm-available", requireAuth, handleConfirmAvailable);
router.post("/listings/:listingId/view",              handleRecordView);

export default router;
