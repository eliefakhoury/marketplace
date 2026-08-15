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
import { eq, sql, and, gte, lte, ilike, inArray } from "drizzle-orm";
import { count } from "drizzle-orm";
import { db, listingsTable, savedListingsTable, conversationsTable, listingReportsTable, listingDailyViewsTable, listingInspectionRequestsTable, listingAvailabilitySlotsTable, notificationsTable, usersTable, dealersTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import { formatListing } from "../formatters/listing.formatter";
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
  handleUpdateSaveFolder,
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

// GET /listings/value-estimate?make=&model=&year=&mileage=
router.get("/listings/value-estimate", async (req, res): Promise<void> => {
  const { make, model, year, mileage } = req.query as Record<string, string>;

  if (!make || !model || !year) {
    res.status(400).json({ error: "make, model, year are required" });
    return;
  }

  const yearNum = parseInt(year, 10);
  const mileageNum = mileage ? parseInt(mileage, 10) : null;

  if (isNaN(yearNum)) {
    res.status(400).json({ error: "year must be a number" });
    return;
  }

  // Query live listings matching make + model + year (±1 year)
  const rows = await db
    .select({
      price: listingsTable.price,
      mileage: listingsTable.mileage,
    })
    .from(listingsTable)
    .where(
      and(
        eq(listingsTable.status, "live"),
        ilike(listingsTable.make, make.trim()),
        ilike(listingsTable.model, model.trim()),
        gte(listingsTable.year, yearNum - 1),
        lte(listingsTable.year, yearNum + 1),
      ),
    );

  if (rows.length === 0) {
    res.json({ estimated: null, confidence: "none", message: "Pas assez de données" });
    return;
  }

  // Calculate stats
  const prices = rows.map((r) => r.price);
  const avgPrice = prices.reduce((sum, p) => sum + p, 0) / prices.length;
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const comparables = rows.length;

  // Mileage adjustment: for every 10,000 km above average, reduce by 2.5%
  let estimated = avgPrice;
  if (mileageNum != null) {
    const avgMileage = rows
      .filter((r) => r.mileage != null)
      .reduce((sum, r, _, arr) => sum + (r.mileage ?? 0) / arr.length, 0);

    if (avgMileage > 0) {
      const excess10k = (mileageNum - avgMileage) / 10_000;
      if (excess10k > 0) {
        estimated = avgPrice * Math.pow(0.975, excess10k);
      }
    }
  }

  // Clamp estimated to [minPrice, maxPrice]
  estimated = Math.max(minPrice, Math.min(maxPrice, estimated));
  estimated = Math.round(estimated);

  // Confidence
  let confidence: "high" | "medium" | "low";
  if (comparables >= 5) confidence = "high";
  else if (comparables >= 2) confidence = "medium";
  else confidence = "low";

  res.json({
    estimated,
    min: minPrice,
    max: maxPrice,
    confidence,
    comparables,
  });
});

// ── Authenticated reads (specific paths before wildcard) ──────────────────────

router.get("/listings/batch",                   handleBatchListings);
router.get("/listings/saved",      requireAuth, handleGetSavedListings);
router.get("/listings/my",         requireAuth, handleGetMyListings);
router.get("/listings/broadcast",  requireAuth, handleGetBroadcastListings);

// GET /listings/recommended — personalized recommendations for the authenticated user
router.get("/listings/recommended", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user!;

  // Step 1: Get user's preferred makes from saved listings
  const savedMakeRows = await db.execute(
    sql`SELECT l.make, COUNT(*) as cnt
        FROM saved_listings sl
        JOIN listings l ON l.id = sl.listing_id
        WHERE sl.user_id = ${user.id}
        GROUP BY l.make
        ORDER BY cnt DESC
        LIMIT 3`
  );
  const preferredMakes: string[] = (savedMakeRows.rows as { make: string }[]).map(r => r.make);

  if (preferredMakes.length > 0) {
    // Find recent live listings matching preferred makes (not already saved, not own listings)
    const savedIds = await db
      .select({ id: savedListingsTable.listingId })
      .from(savedListingsTable)
      .where(eq(savedListingsTable.userId, user.id));
    const savedListingIds = savedIds.map(r => r.id);

    const rows = await db
      .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
      .where(
        and(
          eq(listingsTable.status, 'live'),
          sql`${listingsTable.userId} != ${user.id}`,
          inArray(listingsTable.make, preferredMakes),
          savedListingIds.length > 0
            ? sql`${listingsTable.id} NOT IN (${sql.join(savedListingIds.map(id => sql`${id}`), sql`, `)})`
            : sql`TRUE`,
        ),
      )
      .orderBy(sql`${listingsTable.createdAt} DESC`)
      .limit(8);

    res.json({ listings: rows.map(r => formatListing(r.listing, r.seller, r.dealer)), reason: 'based_on_saves' });
    return;
  }

  // Step 2: Fallback — find user's most-used location from their own listings
  const userLocationRow = await db.execute(
    sql`SELECT location, COUNT(*) as cnt
        FROM listings
        WHERE user_id = ${user.id}
        GROUP BY location
        ORDER BY cnt DESC
        LIMIT 1`
  );
  const userLocation: string | null = (userLocationRow.rows as { location: string }[])[0]?.location ?? null;

  if (userLocation) {
    const rows = await db
      .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
      .where(
        and(
          eq(listingsTable.status, 'live'),
          sql`${listingsTable.userId} != ${user.id}`,
          ilike(listingsTable.location, `%${userLocation}%`),
        ),
      )
      .orderBy(sql`${listingsTable.createdAt} DESC`)
      .limit(8);

    if (rows.length > 0) {
      res.json({ listings: rows.map(r => formatListing(r.listing, r.seller, r.dealer)), reason: 'by_location', city: userLocation });
      return;
    }
  }

  // Step 3: Final fallback — most recent listings
  const rows = await db
    .select({ listing: listingsTable, seller: usersTable, dealer: dealersTable })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
    .leftJoin(dealersTable, eq(listingsTable.dealerId, dealersTable.id))
    .where(
      and(
        eq(listingsTable.status, 'live'),
        sql`${listingsTable.userId} != ${user.id}`,
      ),
    )
    .orderBy(sql`${listingsTable.createdAt} DESC`)
    .limit(8);

  res.json({ listings: rows.map(r => formatListing(r.listing, r.seller, r.dealer)), reason: 'recent' });
});

// GET /listings/check-vin?vin=XXXXX — check if a VIN is already used in a live/pending listing
router.get("/listings/check-vin", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const vin = (req.query.vin as string ?? '').trim().toUpperCase();

  if (!vin) {
    res.status(400).json({ error: "vin query param is required" });
    return;
  }

  const matches = await db
    .select({
      id: listingsTable.id,
      title: listingsTable.title,
      status: listingsTable.status,
      userId: listingsTable.userId,
    })
    .from(listingsTable)
    .where(
      and(
        sql`UPPER(${listingsTable.vin}) = ${vin}`,
        inArray(listingsTable.status, ["live", "pending"]),
      ),
    );

  // Filter out the current seller's own draft (pending listing) — only their own pending counts as "not a duplicate"
  const conflicts = matches.filter(m => !(m.userId === user.id && m.status === 'pending'));

  if (conflicts.length === 0) {
    res.json({ exists: false });
    return;
  }

  const first = conflicts[0];
  res.json({ exists: true, listingId: first.id, listingTitle: first.title });
});

// POST /listings/generate-description — AI-powered description generator
router.post("/listings/generate-description", requireAuth, async (req, res): Promise<void> => {
  const { make, model, year, mileage, fuel, condition, transmission, color, features } = req.body as {
    make?: string;
    model?: string;
    year?: string | number;
    mileage?: string | number;
    fuel?: string;
    condition?: string;
    transmission?: string;
    color?: string;
    features?: string[];
  };

  if (!make || !model || !year) {
    res.status(400).json({ error: "make, model, year are required" });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
    return;
  }

  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(apiKey);
  const geminiModel = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

  const featuresList = Array.isArray(features) && features.length > 0 ? features.join(", ") : "Non spécifiées";

  const prompt = `Génère une description courte et attrayante en français pour cette annonce automobile:\n\nMarque: ${make}\nModèle: ${model}\nAnnée: ${year}\nKilométrage: ${mileage ?? "Non spécifié"} km\nCarburant: ${fuel ?? "Non spécifié"}\nÉtat: ${condition ?? "Non spécifié"}\nBoîte: ${transmission ?? "Non spécifiée"}\nCouleur: ${color ?? "Non spécifiée"}\nCaractéristiques: ${featuresList}\n\nÉcris 3-4 phrases engageantes qui mettent en valeur ce véhicule. Ne mentionne pas le prix. Sois factuel et enthousiaste.`;

  const result = await geminiModel.generateContent(prompt);
  const description = result.response.text();

  res.json({ description });
});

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
router.get("/listings/:listingId/daily-stats", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Not found" }); return; }
  if (listing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  const rows = await db.execute(
    sql`SELECT date, views FROM listing_daily_views
        WHERE listing_id = ${listingId}
          AND date >= CURRENT_DATE - INTERVAL '30 days'
        ORDER BY date ASC`,
  );

  res.json(rows.rows);
});

router.get("/listings/:listingId/invoice", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [listing] = await db
    .select({
      id: listingsTable.id,
      userId: listingsTable.userId,
      status: listingsTable.status,
      make: listingsTable.make,
      model: listingsTable.model,
      year: listingsTable.year,
      vin: listingsTable.vin,
      color: listingsTable.color,
      price: listingsTable.price,
      soldAt: listingsTable.soldAt,
      createdAt: listingsTable.createdAt,
    })
    .from(listingsTable)
    .where(eq(listingsTable.id, listingId))
    .limit(1);

  if (!listing) { res.status(404).json({ error: "Annonce introuvable" }); return; }
  if (listing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Accès refusé" }); return; }
  if (listing.status !== "sold") { res.status(400).json({ error: "Cette annonce n'est pas vendue" }); return; }

  const [seller] = await db
    .select({ name: usersTable.name, phone: usersTable.phone })
    .from(usersTable)
    .where(eq(usersTable.id, listing.userId))
    .limit(1);

  const saleDate = listing.soldAt ?? listing.createdAt;
  const saleYear = new Date(saleDate).getFullYear();
  const invoiceNumber = `INV-${listing.id}-${saleYear}`;
  const formattedDate = new Date(saleDate).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const formattedPrice = new Intl.NumberFormat("fr-FR").format(listing.price) + " FCFA";
  const sellerName = seller?.name ?? "—";
  const sellerPhone = seller?.phone ?? "—";

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Facture ${invoiceNumber}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f5f5f5; color: #1a1a1a; padding: 40px 20px; }
    .page { max-width: 680px; margin: 0 auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.10); }
    .header { background: #1a1a2e; color: #fff; padding: 32px 40px 24px; }
    .header h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.5px; }
    .header h1 span { color: #f59e0b; }
    .header p { font-size: 14px; color: #94a3b8; margin-top: 4px; }
    .badge { display: inline-block; margin-top: 14px; background: #f59e0b; color: #1a1a2e; font-weight: 700; font-size: 13px; padding: 4px 14px; border-radius: 20px; letter-spacing: 0.3px; }
    .body { padding: 36px 40px; }
    .meta { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; flex-wrap: wrap; gap: 16px; }
    .meta-block { }
    .meta-block .label { font-size: 11px; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px; }
    .meta-block .value { font-size: 15px; font-weight: 600; color: #1a1a2e; }
    .meta-block .value.large { font-size: 17px; }
    .section { margin-bottom: 28px; }
    .section-title { font-size: 12px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 14px; padding-bottom: 8px; border-bottom: 1px solid #e2e8f0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 24px; }
    .field .field-label { font-size: 11px; color: #94a3b8; font-weight: 600; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 2px; }
    .field .field-value { font-size: 14px; color: #1a1a2e; font-weight: 500; }
    .price-box { margin-top: 28px; background: #f8fafc; border: 2px solid #f59e0b; border-radius: 10px; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; }
    .price-box .price-label { font-size: 14px; font-weight: 600; color: #64748b; }
    .price-box .price-value { font-size: 26px; font-weight: 800; color: #1a1a2e; }
    .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 40px; text-align: center; color: #94a3b8; font-size: 12px; }
    @media print {
      body { background: #fff; padding: 0; }
      .page { box-shadow: none; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="header">
      <h1>Auto<span>Moto</span></h1>
      <p>Marketplace automobile</p>
      <div class="badge">Reçu de vente</div>
    </div>
    <div class="body">
      <div class="meta">
        <div class="meta-block">
          <div class="label">N° de facture</div>
          <div class="value large">${invoiceNumber}</div>
        </div>
        <div class="meta-block" style="text-align:right">
          <div class="label">Date de vente</div>
          <div class="value">${formattedDate}</div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">Informations vendeur</div>
        <div class="grid">
          <div class="field">
            <div class="field-label">Nom</div>
            <div class="field-value">${sellerName}</div>
          </div>
          <div class="field">
            <div class="field-label">Téléphone</div>
            <div class="field-value">${sellerPhone}</div>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">Véhicule vendu</div>
        <div class="grid">
          <div class="field">
            <div class="field-label">Marque</div>
            <div class="field-value">${listing.make}</div>
          </div>
          <div class="field">
            <div class="field-label">Modèle</div>
            <div class="field-value">${listing.model}</div>
          </div>
          <div class="field">
            <div class="field-label">Année</div>
            <div class="field-value">${listing.year}</div>
          </div>
          <div class="field">
            <div class="field-label">Couleur</div>
            <div class="field-value">${listing.color ?? "—"}</div>
          </div>
          ${listing.vin ? `
          <div class="field" style="grid-column:1/-1">
            <div class="field-label">VIN</div>
            <div class="field-value" style="font-family:monospace">${listing.vin}</div>
          </div>` : ""}
        </div>
      </div>

      <div class="price-box">
        <div class="price-label">Prix de vente</div>
        <div class="price-value">${formattedPrice}</div>
      </div>
    </div>
    <div class="footer">
      Ce document est généré automatiquement par AutoMoto
    </div>
  </div>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename=facture-${listing.id}.html`);
  res.send(html);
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

// PATCH /listings/bulk — bulk update listings owned by the authenticated user
router.patch("/listings/bulk", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user!;
  const { ids, action, price } = req.body as { ids: number[]; action: string; price?: number };

  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ error: 'ids must be a non-empty array' }); return;
  }
  if (action !== 'update_price') {
    res.status(400).json({ error: 'Unknown action' }); return;
  }
  if (typeof price !== 'number' || price < 0 || !Number.isInteger(price)) {
    res.status(400).json({ error: 'price must be a non-negative integer' }); return;
  }

  const result = await db
    .update(listingsTable)
    .set({ price })
    .where(and(inArray(listingsTable.id, ids), eq(listingsTable.userId, user.id)));

  res.json({ updated: (result as any).rowCount ?? ids.length });
});

router.post("/listings/:listingId/duplicate",         requireAuth, handleDuplicateListing);
router.post("/listings",                              requireAuth, createListingRateLimit, handleCreateListing);
router.patch("/listings/:listingId",                  requireAuth, handleUpdateListing);
router.delete("/listings/:listingId",                 requireAuth, handleDeleteListing);
router.post("/listings/:listingId/sold",              requireAuth, handleMarkSold);
router.patch("/listings/:listingId/reserve",          requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Not found" }); return; }
  if (listing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  await db.update(listingsTable).set({ isReserved: true }).where(eq(listingsTable.id, listingId));
  res.json({ ok: true, isReserved: true });
});
router.patch("/listings/:listingId/unreserve",        requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Not found" }); return; }
  if (listing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  await db.update(listingsTable).set({ isReserved: false }).where(eq(listingsTable.id, listingId));
  res.json({ ok: true, isReserved: false });
});
router.post("/listings/:listingId/renew",             requireAuth, handleRenewListing);
router.post("/listings/:listingId/offer",             requireAuth, handleSetOffer);
router.post("/listings/:listingId/images",            requireAuth, handleAddImage);
router.put("/listings/:listingId/save",               requireAuth, handleSaveListing);
router.delete("/listings/:listingId/save",            requireAuth, handleUnsaveListing);
router.patch("/listings/:listingId/save/folder",      requireAuth, handleUpdateSaveFolder);
router.post("/listings/:listingId/confirm-available", requireAuth, handleConfirmAvailable);
router.post("/listings/:listingId/view",              handleRecordView);

// POST /listings/:listingId/bump — refresh listing to appear newer (once per 7 days, free)
router.post("/listings/:listingId/bump", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [listing] = await db.select({
    id: listingsTable.id,
    userId: listingsTable.userId,
    status: listingsTable.status,
    lastBumpedAt: listingsTable.lastBumpedAt,
  }).from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);

  if (!listing) { res.status(404).json({ error: "Not found" }); return; }
  if (listing.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }
  if (listing.status !== "live") { res.status(400).json({ error: "Only live listings can be bumped" }); return; }

  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  if (listing.lastBumpedAt) {
    const msAgo = Date.now() - new Date(listing.lastBumpedAt).getTime();
    if (msAgo < SEVEN_DAYS_MS) {
      const nextBumpAt = new Date(new Date(listing.lastBumpedAt).getTime() + SEVEN_DAYS_MS);
      const daysLeft = Math.ceil((nextBumpAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
      res.status(429).json({
        message: `Vous pouvez remonter cette annonce dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}`,
        nextBumpAt: nextBumpAt.toISOString(),
      });
      return;
    }
  }

  const now = new Date();
  await db.update(listingsTable)
    .set({ lastBumpedAt: now, createdAt: now })
    .where(eq(listingsTable.id, listingId));

  const nextBumpAt = new Date(now.getTime() + SEVEN_DAYS_MS);
  res.json({ success: true, nextBumpAt: nextBumpAt.toISOString() });
});

// POST /listings/:listingId/share — increment share count (no auth required)
router.post("/listings/:listingId/share", async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.update(listingsTable).set({ shareCount: sql`share_count + 1` }).where(eq(listingsTable.id, listingId));
  res.json({ ok: true });
});

// POST /listings/:listingId/inspection-request — buyer requests a pre-purchase inspection
router.post('/listings/:listingId/inspection-request', requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: 'Invalid listing ID' }); return; }
  const user = (req as AuthenticatedRequest).user!;

  const [listing] = await db.select({ id: listingsTable.id, status: listingsTable.status })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: 'Not found' }); return; }
  if (listing.status !== 'live') { res.status(400).json({ error: 'Listing is not active' }); return; }

  const { message } = req.body as { message?: string };

  await db.insert(listingInspectionRequestsTable).values({
    listingId,
    requesterId: user.id,
    message: message ?? null,
    status: 'pending',
  });

  res.json({ ok: true });
});

// ── Availability slots ────────────────────────────────────────────────────────

// GET /listings/:listingId/availability — public, returns non-booked slots
router.get('/listings/:listingId/availability', async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: 'Invalid listing ID' }); return; }

  const slots = await db
    .select()
    .from(listingAvailabilitySlotsTable)
    .where(eq(listingAvailabilitySlotsTable.listingId, listingId))
    .orderBy(listingAvailabilitySlotsTable.availableDate, listingAvailabilitySlotsTable.availableFrom);

  res.json(slots);
});

// POST /listings/:listingId/availability — owner adds a slot
router.post('/listings/:listingId/availability', requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: 'Invalid listing ID' }); return; }
  const user = (req as AuthenticatedRequest).user!;

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: 'Not found' }); return; }
  if (listing.userId !== user.id && user.role !== 'admin') { res.status(403).json({ error: 'Forbidden' }); return; }

  const { availableDate, availableFrom, availableTo } = req.body as {
    availableDate: string;
    availableFrom?: string;
    availableTo?: string;
  };
  if (!availableDate) { res.status(400).json({ error: 'availableDate is required' }); return; }

  const [slot] = await db.insert(listingAvailabilitySlotsTable).values({
    listingId,
    availableDate,
    availableFrom: availableFrom ?? '09:00',
    availableTo: availableTo ?? '18:00',
  }).returning();

  res.status(201).json(slot);
});

// DELETE /listings/:listingId/availability/:slotId — owner removes a slot
router.delete('/listings/:listingId/availability/:slotId', requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  const slotId = parseInt(String(req.params.slotId), 10);
  if (isNaN(listingId) || isNaN(slotId)) { res.status(400).json({ error: 'Invalid ID' }); return; }
  const user = (req as AuthenticatedRequest).user!;

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: 'Not found' }); return; }
  if (listing.userId !== user.id && user.role !== 'admin') { res.status(403).json({ error: 'Forbidden' }); return; }

  await db.delete(listingAvailabilitySlotsTable)
    .where(eq(listingAvailabilitySlotsTable.id, slotId));

  res.json({ ok: true });
});

// POST /listings/:listingId/availability/:slotId/book — buyer books a slot
router.post('/listings/:listingId/availability/:slotId/book', requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  const slotId = parseInt(String(req.params.slotId), 10);
  if (isNaN(listingId) || isNaN(slotId)) { res.status(400).json({ error: 'Invalid ID' }); return; }
  const user = (req as AuthenticatedRequest).user!;

  const [slot] = await db.select()
    .from(listingAvailabilitySlotsTable)
    .where(eq(listingAvailabilitySlotsTable.id, slotId))
    .limit(1);
  if (!slot) { res.status(404).json({ error: 'Slot not found' }); return; }
  if (slot.listingId !== listingId) { res.status(400).json({ error: 'Slot does not belong to this listing' }); return; }
  if (slot.isBooked) { res.status(409).json({ error: 'Ce créneau est déjà réservé' }); return; }

  const [listing] = await db.select({ id: listingsTable.id, userId: listingsTable.userId, title: listingsTable.title })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: 'Listing not found' }); return; }

  if (listing.userId === user.id) { res.status(400).json({ error: 'Vous ne pouvez pas réserver votre propre créneau' }); return; }

  await db.update(listingAvailabilitySlotsTable)
    .set({ isBooked: true })
    .where(eq(listingAvailabilitySlotsTable.id, slotId));

  // Notify the seller
  try {
    const dateStr = new Date(slot.availableDate).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    await db.insert(notificationsTable).values({
      userId: listing.userId,
      type: 'message' as any,
      title: 'Essai réservé',
      body: `Un acheteur a réservé un créneau d'essai pour "${listing.title}" — ${dateStr} de ${slot.availableFrom} à ${slot.availableTo}.`,
      url: `/sell/modifier/${listingId}`,
    });
  } catch (_e) { /* non-blocking */ }

  res.json({ ok: true });
});

// GET /listings/:listingId/contact-phone — reveal seller's phone (non-owner buyers only)
router.get('/listings/:listingId/contact-phone', requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) { res.status(400).json({ error: 'Invalid listing ID' }); return; }
  const user = (req as AuthenticatedRequest).user!;

  const [row] = await db
    .select({ userId: listingsTable.userId, phone: usersTable.phone })
    .from(listingsTable)
    .innerJoin(usersTable, eq(usersTable.id, listingsTable.userId))
    .where(eq(listingsTable.id, listingId))
    .limit(1);

  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  if (row.userId === user.id) { res.status(403).json({ error: 'Cannot reveal your own phone number' }); return; }

  res.json({ phone: row.phone });
});

// POST /listings/:listingId/report
router.post('/listings/:listingId/report', requireAuth, async (req, res): Promise<any> => {
  const listingId = parseInt(String(req.params.listingId), 10);
  if (isNaN(listingId)) return res.status(400).json({ error: 'Invalid listing ID' });
  const { reason, details } = req.body as { reason: string; details?: string };
  if (!reason) return res.status(400).json({ error: 'reason required' });
  const user = (req as AuthenticatedRequest).user!;
  try {
    const isStolenVehicle = reason === 'stolen_vehicle';
    const reportDetails = isStolenVehicle
      ? `[PRIORITÉ HAUTE] ${details ?? ''}`.trim()
      : (details ?? null);

    await db.insert(listingReportsTable).values({
      listingId,
      reporterId: user.id,
      reason,
      details: reportDetails,
    }).onConflictDoNothing();

    if (isStolenVehicle) {
      // Auto-pause the listing pending review
      await db.update(listingsTable)
        .set({ status: 'paused' as any })
        .where(eq(listingsTable.id, listingId));

      // Notify all admins
      const admins = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.role, 'admin'));

      if (admins.length > 0) {
        await db.insert(notificationsTable).values(
          admins.map(admin => ({
            userId: admin.id,
            type: 'listing_approved' as const,
            title: '🚨 Signalement urgent: Véhicule potentiellement volé',
            body: `L'annonce #${listingId} a été signalée comme véhicule volé/suspendu et mise en pause automatiquement.`,
            url: `/admin?tab=listing-reports`,
          }))
        );
      }
    }

    res.json({ ok: true });
  } catch (e: any) {
    res.status(500).json({ error: 'Failed to save report' });
  }
});

export default router;
