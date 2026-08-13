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
import { requireAuth } from "../middlewares/auth";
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
router.get("/listings/:listingId", handleGetListing);

// ── Mutations ─────────────────────────────────────────────────────────────────

router.post("/listings/:listingId/duplicate",         requireAuth, handleDuplicateListing);
router.post("/listings",                              requireAuth, handleCreateListing);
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
