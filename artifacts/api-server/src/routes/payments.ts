import { Router, type IRouter } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { createNotification } from "../lib/notifications";
import { eq, and, inArray, lte, gte } from "drizzle-orm";
import { db, paymentsTable, listingsTable, siteSettingsTable, listingFeesTable, usersTable, discountCampaignsTable } from "@workspace/db";
import { sendWhatsAppMessage } from "../lib/twilio";
import { renewListing as renewListingService } from "../services/listing.service";
import { PayListingFeeBody, PayPremiumFeatureBody } from "@workspace/api-zod";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import {
  initiate, verifyPayment, verifyWebhookSignature, parseWebhook,
  DEV_MODE, type MobileMoneyProvider,
} from "../lib/mobileMoney";

// Rate limiter for the CinetPay webhook endpoint.
// CinetPay retries on non-2xx, so the limit must be generous enough to allow
// legitimate retries (typically 3–5 per transaction) across many concurrent
// transactions, while still blocking a sustained flood from a single IP.
// 120 calls per 2-minute window = ~1 req/sec sustained before limiting.
const webhookRateLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  max: 120,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ""),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many webhook calls from this IP" },
  // Never skip in any environment — rate limiting the public webhook is always desirable
});

const router: IRouter = Router();

// ── Pricing constants (single source of truth on the server) ─────────────────
// All prices are integral XOF — no fractional amounts allowed (CinetPay requires integer).
const BOOST_PRICES: Record<"sponsored_banner" | "top_category", Record<7 | 15 | 30, number>> = {
  sponsored_banner: { 7: 25_000, 15: 45_000, 30: 80_000 },
  top_category:     { 7: 15_000, 15: 27_000, 30: 48_000 },
};
const ALLOWED_BOOST_DURATIONS = [7, 15, 30] as const;
const LISTING_FEE_XOF = 10_000;

function computeBoostAmount(
  featureType: "sponsored_banner" | "top_category" | "both_boosts",
  durationDays: 7 | 15 | 30,
): number {
  if (featureType === "both_boosts") {
    return BOOST_PRICES["sponsored_banner"][durationDays] + BOOST_PRICES["top_category"][durationDays];
  }
  return BOOST_PRICES[featureType][durationDays];
}

// POST /payments/listing-fee
router.post("/payments/listing-fee", requireAuth, async (req, res): Promise<void> => {
  const parsed = PayListingFeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = (req as AuthenticatedRequest).user;
  const { listingId, reference } = parsed.data;

  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.userId, user.id)))
    .limit(1);

  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const [payment] = await db
    .insert(paymentsTable)
    .values({
      userId: user.id,
      listingId,
      type: "listing_fee",
      amount: LISTING_FEE_XOF,
      currency: "XOF",
      status: "completed",
      reference,
    })
    .returning();

  req.log.info({ userId: user.id, listingId, paymentId: payment.id }, "Listing fee paid");
  res.json(payment);
});

// POST /payments/premium
router.post("/payments/premium", requireAuth, async (req, res): Promise<void> => {
  const parsed = PayPremiumFeatureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = (req as AuthenticatedRequest).user;
  const { listingId, featureType, durationDays = 7, paymentMethod, reference } = parsed.data;

  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.userId, user.id)))
    .limit(1);

  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  // Only allow boosting live listings — prevent sellers from being charged for
  // listings that are pending, rejected, expired, or already sold.
  if (listing.status !== "live") {
    res.status(400).json({ error: "Only live listings can be boosted" });
    return;
  }

  const amount = computeBoostAmount(featureType as "sponsored_banner" | "top_category", durationDays as 7 | 15 | 30);

  const [payment] = await db
    .insert(paymentsTable)
    .values({
      userId: user.id,
      listingId,
      type: featureType,
      amount,
      currency: "XOF",
      status: "pending",
      reference,
      provider: paymentMethod as any,
      externalRef: String(durationDays),
    })
    .returning();

  res.json(payment);
});

// POST /payments/mobile-money/initiate
router.post("/payments/mobile-money/initiate", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const {
    listingId,
    provider,
    phone,
    returnUrl,
    featureType,         // "sponsored_banner" | "top_category" | "dealer_radius" | "inspection_fee" | undefined (listing_fee)
    durationDays:  rawDuration,
    radiusKm:      rawRadius,
    includeInspectionFee, // boolean — when true, adds the mechanic inspection fee on top of the base amount
  } = req.body ?? {};

  if (!listingId || !provider || !phone) {
    res.status(400).json({ error: "listingId, provider and phone are required" });
    return;
  }

  // Verify the listing belongs to this user
  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, Number(listingId)), eq(listingsTable.userId, user.id)))
    .limit(1);

  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }

  // ── Server-side pricing — never trust client-supplied amount ────────────────
  let paymentType: "listing_fee" | "sponsored_banner" | "top_category" | "both_boosts" | "dealer_radius" | "inspection_fee" = "listing_fee";
  let amount: number;
  let durationDays: number | null = null;
  let radiusKm: number | null = null;

  // Helper: read inspection fee from site settings (falls back to 0 when unset)
  async function getInspectionFee(): Promise<number> {
    const [s] = await db.select().from(siteSettingsTable).where(eq(siteSettingsTable.key, "mechanic_inspection_fee")).limit(1);
    return s ? parseInt(s.value, 10) : 0;
  }

  if (featureType === "sponsored_banner" || featureType === "top_category" || featureType === "both_boosts") {
    // Mirror the /payments/premium guard: only live listings can be boosted.
    // Without this check a seller can pay for a boost on a pending/rejected
    // listing; the webhook would mark the payment completed but skip activation
    // (listing not live), so the seller pays and gets nothing.
    if (listing.status !== "live") {
      res.status(400).json({ error: "Only live listings can be boosted" });
      return;
    }
    const dur = Number(rawDuration);
    if (!ALLOWED_BOOST_DURATIONS.includes(dur as any)) {
      res.status(400).json({
        error: `durationDays must be one of ${ALLOWED_BOOST_DURATIONS.join(", ")} for boost payments`,
      });
      return;
    }
    paymentType  = featureType;
    durationDays = dur;
    amount       = computeBoostAmount(featureType, dur as 7 | 15 | 30);
    // Bundle inspection fee when requested (concierge + boost + inspection case)
    if (includeInspectionFee) amount += await getInspectionFee();
  } else if (featureType === "dealer_radius") {
    // Dealer-broadcast payment — price derived from slider settings via linear interpolation.
    // Settings keys: dealer_radius_km_min, dealer_radius_km_max,
    //                dealer_radius_price_min, dealer_radius_price_max,
    //                dealer_radius_national_price
    const km = rawRadius ? Number(rawRadius) : null; // null = national
    const settingKeys = [
      "dealer_radius_km_min",
      "dealer_radius_km_max",
      "dealer_radius_price_min",
      "dealer_radius_price_max",
      "dealer_radius_national_price",
    ];
    const rows = await db
      .select()
      .from(siteSettingsTable)
      .where(inArray(siteSettingsTable.key, settingKeys));
    const getSetting = (key: string, fallback: number) => {
      const row = rows.find(r => r.key === key);
      const v = row ? parseInt(row.value, 10) : NaN;
      return isNaN(v) ? fallback : v;
    };
    const kmMin        = getSetting("dealer_radius_km_min",        25);
    const kmMax        = getSetting("dealer_radius_km_max",       500);
    const priceMin     = getSetting("dealer_radius_price_min",  5_000);
    const priceMax     = getSetting("dealer_radius_price_max", 30_000);
    const nationalPrice = getSetting("dealer_radius_national_price", 100_000);

    if (km === null) {
      // National coverage — flat rate
      amount = nationalPrice;
    } else {
      const t = Math.min(1, Math.max(0, (km - kmMin) / Math.max(1, kmMax - kmMin)));
      amount  = Math.round(priceMin + t * (priceMax - priceMin));
    }
    paymentType = "dealer_radius";
    radiusKm    = km;
    if (includeInspectionFee) amount += await getInspectionFee();
  } else if (featureType === "inspection_fee") {
    // Standalone 18-point mechanic inspection payment — amount from admin site settings
    paymentType = "inspection_fee";
    amount      = await getInspectionFee();
    if (amount <= 0) {
      res.status(400).json({ error: "Inspection fee is not configured. Contact the admin." });
      return;
    }
  } else {
    // Default: listing publication fee
    amount = LISTING_FEE_XOF;
    // Bundle inspection fee when both listing fee and inspection are being paid together
    if (includeInspectionFee) amount += await getInspectionFee();
  }

  // Create a pending payment record — amount and duration/radius are server-computed
  const [payment] = await db
    .insert(paymentsTable)
    .values({
      userId:     user.id,
      listingId:  Number(listingId),
      type:       paymentType,
      amount,
      currency:   "XOF",
      status:     "pending",
      provider:   provider as MobileMoneyProvider,
      payerPhone: String(phone),
      // For boosts: stores durationDays. For dealer_radius: stores radiusKm (0 = national),
      // with "|inspection" suffix when the mechanic inspection fee is bundled in.
      reference:  durationDays !== null ? String(durationDays)
        : paymentType === "dealer_radius"
          ? `${radiusKm ?? 0}${includeInspectionFee ? "|inspection" : ""}`
          : null,
    })
    .returning();

  const baseUrl = `${req.protocol}://${req.get("host")}`;
  const boostLabel = paymentType === "sponsored_banner" ? "À la une"
    : paymentType === "top_category"  ? "Top catégorie"
    : paymentType === "both_boosts"   ? "À la une + Top catégorie"
    : null;
  const radiusLabel = radiusKm !== null ? `${radiusKm} km` : "National";
  const description = paymentType === "listing_fee"
    ? `Publication annonce #${listingId} — AutoMoto`
    : paymentType === "dealer_radius"
      ? `Diffusion concessionnaires ${radiusLabel} — annonce #${listingId}`
      : `Boost "${boostLabel}" ${durationDays}j — annonce #${listingId}`;

  let result;
  try {
    result = await initiate({
      internalRef:    String(payment.id),
      provider:       provider as MobileMoneyProvider,
      phone:          String(phone),
      amount,
      description,
      notifyUrl:      `${baseUrl}/api/payments/mobile-money/webhook`,
      returnUrl:      returnUrl ?? `${baseUrl}/account?boost_pending=1`,
      devCompleteUrl: `${baseUrl}/api/payments/mobile-money/dev-complete/${payment.id}`,
    });
  } catch (err: any) {
    // Clean up the pending record if the aggregator call fails
    await db.delete(paymentsTable).where(eq(paymentsTable.id, payment.id));
    req.log.error({ err: err.message }, "Aggregator initiate failed");
    res.status(502).json({ error: "Payment gateway error — please try again." });
    return;
  }

  // Persist the aggregator payment_token
  await db
    .update(paymentsTable)
    .set({ externalRef: result.externalRef })
    .where(eq(paymentsTable.id, payment.id));

  req.log.info(
    { paymentId: payment.id, provider, paymentType, amount, externalRef: result.externalRef },
    "Mobile money payment initiated",
  );
  res.json({ paymentId: payment.id, externalRef: result.externalRef, redirectUrl: result.redirectUrl });
});

// POST /payments/renewal/initiate — Task #24: payment-gated listing renewal via mobile money
// Stores "renewal:{durationDays}" in reference so the webhook auto-executes renewListing on success.
router.post("/payments/renewal/initiate", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const { listingId, provider, phone, durationDays: rawDuration, returnUrl } = req.body ?? {};

  if (!listingId || !provider || !phone || rawDuration == null) {
    res.status(400).json({ error: "listingId, provider, phone et durationDays sont requis" });
    return;
  }

  const dur = Number(rawDuration);
  if (!Number.isInteger(dur) || dur < 7 || dur > 365) {
    res.status(400).json({ error: "durationDays doit être compris entre 7 et 365" });
    return;
  }

  // Verify listing belongs to this user
  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, Number(listingId)), eq(listingsTable.userId, user.id)))
    .limit(1);
  if (!listing) { res.status(404).json({ error: "Annonce introuvable" }); return; }

  // Look up the renewal fee for this duration (0 = free)
  const [feeEntry] = await db
    .select({ priceXof: listingFeesTable.priceXof })
    .from(listingFeesTable)
    .where(eq(listingFeesTable.durationDays, dur))
    .limit(1);
  const originalPrice = feeEntry?.priceXof ?? 0;

  // Check for an active renewal discount campaign
  const now = new Date();
  const [activeCampaign] = await db
    .select()
    .from(discountCampaignsTable)
    .where(
      and(
        eq(discountCampaignsTable.isActive, true),
        eq(discountCampaignsTable.type, "renewal"),
        lte(discountCampaignsTable.startsAt, now),
        gte(discountCampaignsTable.endsAt, now),
      ),
    )
    .limit(1);

  const discountApplied = activeCampaign != null && originalPrice > 0;
  const discountPct     = discountApplied ? activeCampaign.discountPct : 0;
  const amount          = discountApplied
    ? Math.round(originalPrice * (1 - discountPct / 100))
    : originalPrice;

  if (originalPrice === 0) {
    // Free renewal — execute immediately without a payment record
    const updated = await renewListingService(listing.id, user.id, false, dur, null);
    res.json({ free: true, listing: updated, discountApplied: false, discountPct: 0, originalPrice: 0, finalPrice: 0 });
    return;
  }

  // Create a pending payment record; reference encodes the renewal duration
  const [payment] = await db
    .insert(paymentsTable)
    .values({
      userId:     user.id,
      listingId:  listing.id,
      type:       "listing_fee",
      amount,
      currency:   "XOF",
      status:     "pending",
      provider:   provider as MobileMoneyProvider,
      payerPhone: String(phone),
      reference:  `renewal:${dur}`,
    })
    .returning();

  const baseUrl = `${req.protocol}://${req.get("host")}`;
  let result;
  try {
    result = await initiate({
      internalRef:    String(payment.id),
      provider:       provider as MobileMoneyProvider,
      phone:          String(phone),
      amount,
      description:    `Prolongation annonce #${listing.id} — ${dur} jours${discountApplied ? ` (remise ${discountPct}%)` : ""}`,
      notifyUrl:      `${baseUrl}/api/payments/mobile-money/webhook`,
      returnUrl:      returnUrl ?? `${baseUrl}/account?tab=annonces`,
      devCompleteUrl: `${baseUrl}/api/payments/mobile-money/dev-complete/${payment.id}`,
    });
  } catch (err: any) {
    await db.delete(paymentsTable).where(eq(paymentsTable.id, payment.id));
    req.log.error({ err: err.message }, "Aggregator initiate failed for renewal");
    res.status(502).json({ error: "Erreur de passerelle de paiement — réessayez." });
    return;
  }

  await db.update(paymentsTable)
    .set({ externalRef: result.externalRef })
    .where(eq(paymentsTable.id, payment.id));

  req.log.info({ paymentId: payment.id, listingId: listing.id, dur, amount, discountApplied, discountPct, originalPrice }, "Renewal payment initiated");
  res.status(201).json({
    paymentId:       payment.id,
    redirectUrl:     result.redirectUrl,
    discountApplied,
    discountPct,
    originalPrice,
    finalPrice:      amount,
  });
});

// POST /payments/mobile-money/webhook  (called by CinetPay, no auth)
router.post("/payments/mobile-money/webhook", webhookRateLimiter, async (req, res): Promise<void> => {
  const rawBody = JSON.stringify(req.body);
  const sig     = req.headers["x-token"] as string | undefined;

  if (!verifyWebhookSignature(rawBody, sig)) {
    res.status(401).json({ error: "Invalid signature" });
    return;
  }

  const payload = parseWebhook(req.body);
  if (!payload) { res.status(400).json({ error: "Unrecognised webhook shape" }); return; }

  // Correlate using our internal payment ID (= the transaction_id we submitted)
  const paymentId = parseInt(payload.internalId, 10);
  if (isNaN(paymentId)) { res.status(400).json({ error: "Invalid internalId" }); return; }

  const [payment] = await db
    .select()
    .from(paymentsTable)
    .where(eq(paymentsTable.id, paymentId))
    .limit(1);

  if (!payment) { res.status(404).json({ error: "Payment not found" }); return; }

  // Idempotency guard: only process when still pending
  if (payment.status !== "pending") {
    req.log.info({ paymentId, status: payment.status }, "Webhook ignored — payment already processed");
    res.json({ ok: true });
    return;
  }

  // Always verify via CinetPay's check API before any terminal state transition.
  // We never trust the webhook body's declared status (completed, failed, cancelled)
  // because the endpoint is unauthenticated — a forged "REFUSED" could permanently
  // cancel a legitimate paid payment.  Only dev mode skips this.
  let confirmedStatus: string;
  if (DEV_MODE) {
    confirmedStatus = payload.status;
  } else {
    try {
      const verification = await verifyPayment(payload.internalId);
      if (!verification) {
        req.log.warn({ paymentId }, "CinetPay verification returned null — leaving payment pending");
        res.status(500).json({ error: "Verification unavailable — will retry" });
        return;
      }
      // Derive final status solely from the verified response
      confirmedStatus = verification.status;

      // Additional integrity checks on the verified data
      if (verification.status === "completed") {
        if (verification.amount !== payment.amount) {
          req.log.warn(
            { paymentId, expected: payment.amount, got: verification.amount },
            "CinetPay amount mismatch — marking failed",
          );
          confirmedStatus = "failed";
        } else if (verification.currency !== "XOF") {
          req.log.warn(
            { paymentId, currency: verification.currency },
            "CinetPay currency mismatch — marking failed",
          );
          confirmedStatus = "failed";
        }
      }
      // site_id correlation is implicit — API key is site-scoped
    } catch (err: any) {
      req.log.error({ paymentId, err: err.message }, "CinetPay verification call failed — leaving payment pending");
      // Leave payment pending so CinetPay retries the webhook
      res.status(500).json({ error: "Verification failed — will retry" });
      return;
    }
  }

  // Only transition pending → a terminal status; leave pending if still unresolved
  if (confirmedStatus === "pending") {
    req.log.info({ paymentId }, "CinetPay reports payment still pending — no state change");
    res.json({ ok: true });
    return;
  }

  // Atomic compare-and-swap: pending → confirmedStatus.
  // `.returning()` returns the updated row only when the WHERE matched —
  // i.e. this callback "won" the race.  Concurrent duplicates get 0 rows
  // and must NOT activate the boost.
  const updated = await db
    .update(paymentsTable)
    .set({ status: confirmedStatus as "completed" | "failed" | "cancelled", updatedAt: new Date() })
    .where(and(eq(paymentsTable.id, payment.id), eq(paymentsTable.status, "pending")))
    .returning({ id: paymentsTable.id });

  const didUpdate = updated.length > 0;

  if (!didUpdate) {
    req.log.info({ paymentId }, "Webhook ignored — concurrent update already processed this payment");
    res.json({ ok: true });
    return;
  }

  // Only the callback that won the CAS activates the boost.
  if (confirmedStatus === "completed" && payment.listingId) {
    const isBoost = payment.type === "sponsored_banner" || payment.type === "top_category" || payment.type === "both_boosts";
    if (isBoost) {
      // Re-verify listing is still live before activating — guards against the
      // edge case where a listing was taken down between initiation and callback.
      const [currentListing] = await db
        .select({ id: listingsTable.id, status: listingsTable.status, title: listingsTable.title })
        .from(listingsTable)
        .where(eq(listingsTable.id, payment.listingId))
        .limit(1);

      if (!currentListing || currentListing.status !== "live") {
        req.log.warn(
          { paymentId, listingId: payment.listingId, listingStatus: currentListing?.status },
          "Boost activation skipped — listing is no longer live",
        );
        // Flag the payment so admins can identify it for review / refund
        await db.update(paymentsTable)
          .set({ reference: [payment.reference, "boost_skipped:listing_not_live"].filter(Boolean).join("|") })
          .where(eq(paymentsTable.id, paymentId));
        // Notify the seller so they are not left wondering why their boost never appeared
        createNotification({
          userId: payment.userId,
          type: "boost_activated",
          title: "⚠️ Boost non appliqué",
          body: "Votre paiement de boost a bien été reçu, mais votre annonce n'était plus active au moment de son traitement. Contactez le support pour un remboursement ou republiez votre annonce.",
          url: "/account",
        });
        res.json({ ok: true });
        return;
      }

      const durationDays = payment.reference ? parseInt(payment.reference, 10) : 7;
      const featuredUntil = new Date();
      featuredUntil.setDate(featuredUntil.getDate() + durationDays);

      const listingUpdate =
        payment.type === "both_boosts"
          ? { isFeatured: true, isTopCategory: true, featuredUntil }
          : payment.type === "sponsored_banner"
            ? { isFeatured: true,    featuredUntil }
            : { isTopCategory: true, featuredUntil };

      await db
        .update(listingsTable)
        .set(listingUpdate)
        .where(and(eq(listingsTable.id, payment.listingId), eq(listingsTable.status, "live")));

      req.log.info(
        { paymentId, listingId: payment.listingId, type: payment.type, durationDays, featuredUntil },
        "Boost auto-activated after successful payment",
      );

      // In-app notification to seller
      createNotification({
        userId: payment.userId,
        type: "boost_activated",
        title: "🚀 Votre boost est actif !",
        body: `Votre annonce « ${currentListing?.title ?? `#${payment.listingId}`} » est maintenant mise en avant pour ${durationDays} jours.`,
        url: `/listings/${payment.listingId}`,
      });
    }

    if (payment.type === "dealer_radius") {
      const km = payment.reference ? parseInt(payment.reference, 10) : null;
      const dealerRadiusKm = (km !== null && !isNaN(km) && km > 0) ? km : null;
      await db
        .update(listingsTable)
        .set({ dealerRadiusKm })
        .where(eq(listingsTable.id, payment.listingId));
      req.log.info(
        { paymentId, listingId: payment.listingId, dealerRadiusKm },
        "Dealer radius set after payment completion",
      );
      // If the inspection fee was bundled in, notify so a technician can be scheduled
      if (payment.reference?.includes("|inspection")) {
        createNotification({
          userId: payment.userId,
          type: "listing_published",
          title: "🔧 Paiement d'inspection reçu",
          body: `Votre paiement pour la vérification mécanique a été reçu. Un technicien sera affecté à votre véhicule.`,
          url: `/account`,
        });
      }
    }

    // Notify seller that their listing fee was received and listing is under review
    if (payment.type === "listing_fee") {
      if (payment.reference?.startsWith("renewal:")) {
        // Task #24 — Renewal payment: auto-execute the listing renewal and notify the seller
        const renewDays = parseInt((payment.reference ?? "").replace("renewal:", ""), 10);
        if (payment.listingId && !isNaN(renewDays)) {
          try {
            await renewListingService(payment.listingId, payment.userId, true, renewDays, null);
            createNotification({
              userId: payment.userId,
              type: "listing_published",
              title: "🔄 Annonce prolongée",
              body: `Votre annonce a été prolongée de ${renewDays} jours après validation du paiement.`,
              url: `/account?tab=annonces`,
            });
            const [sellerR] = await db.select({ phone: usersTable.phone })
              .from(usersTable).where(eq(usersTable.id, payment.userId)).limit(1);
            if (sellerR?.phone) {
              sendWhatsAppMessage(sellerR.phone,
                `🔄 *AutoMoto — Annonce prolongée*\n\nVotre annonce a été prolongée de ${renewDays} jours suite à confirmation du paiement.\n\nConsultez votre espace : automoto.ci/account?tab=annonces`,
              ).catch(() => {});
            }
          } catch (renewErr) {
            req.log.warn({ renewErr, paymentId, listingId: payment.listingId }, "Renewal failed after payment completion");
          }
        }
      } else {
        createNotification({
          userId: payment.userId,
          type: "listing_published",
          title: "💳 Paiement reçu",
          body: `Votre paiement de publication a été reçu. Votre annonce est en cours d'examen.`,
          url: `/account`,
        });
        // WhatsApp confirmation on listing fee — completes the notification chain
        const [sellerF] = await db.select({ phone: usersTable.phone })
          .from(usersTable).where(eq(usersTable.id, payment.userId)).limit(1);
        if (sellerF?.phone) {
          sendWhatsAppMessage(sellerF.phone,
            `💳 *AutoMoto — Paiement reçu*\n\nVotre paiement de publication a bien été reçu. Votre annonce est en cours d'examen par notre équipe.\n\nSuivez son statut : automoto.ci/account?tab=annonces`,
          ).catch(() => {});
        }
      }
    }

    // Notify seller that their inspection fee was received and a technician will be scheduled
    if (payment.type === "inspection_fee") {
      createNotification({
        userId: payment.userId,
        type: "listing_published",
        title: "🔧 Paiement d'inspection reçu",
        body: `Votre paiement pour la vérification mécanique a été reçu. Un technicien sera affecté à votre véhicule.`,
        url: `/account`,
      });
    }
  }

  // Notify seller on payment failure so they can retry
  if (confirmedStatus === "failed" || confirmedStatus === "cancelled") {
    const typeLabel =
      payment.type === "listing_fee"    ? "publication"
      : payment.type === "inspection_fee" ? "vérification mécanique"
      : payment.type === "dealer_radius"  ? "diffusion concessionnaires"
      : "boost";
    createNotification({
      userId: payment.userId,
      type: "listing_published",   // closest generic type available
      title: confirmedStatus === "cancelled" ? "❌ Paiement annulé" : "❌ Paiement échoué",
      body: `Votre paiement de ${typeLabel} n'a pas abouti. Vous pouvez réessayer depuis votre espace.`,
      url: `/account`,
    });
  }

  req.log.info({ paymentId, status: confirmedStatus }, "Mobile money webhook processed");
  res.json({ ok: true });
});

// GET /payments/mobile-money/dev-complete/:paymentId
// Dev-only endpoint: simulates a completed CinetPay callback so boosts actually
// activate during local development without real credentials.
// Requires authentication and ownership — only the payment owner may call this.
router.get("/payments/mobile-money/dev-complete/:paymentId", requireAuth, async (req, res): Promise<void> => {
  if (!DEV_MODE) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const user      = (req as AuthenticatedRequest).user;
  const paymentId = parseInt(req.params.paymentId as string, 10);
  // Always redirect to the account page — never follow caller-supplied URLs
  const returnUrl = "/account?boost_pending=1";

  if (isNaN(paymentId)) { res.redirect(returnUrl); return; }

  // Ownership check: only the payment owner may trigger dev completion
  const [payment] = await db
    .select()
    .from(paymentsTable)
    .where(and(
      eq(paymentsTable.id, paymentId),
      eq(paymentsTable.userId, user.id),
      eq(paymentsTable.status, "pending"),
    ))
    .limit(1);

  if (!payment) { res.redirect(returnUrl); return; }

  // Atomic CAS: pending → completed; check RETURNING to detect duplicate requests
  const devUpdated = await db
    .update(paymentsTable)
    .set({ status: "completed", updatedAt: new Date() })
    .where(and(eq(paymentsTable.id, payment.id), eq(paymentsTable.status, "pending")))
    .returning({ id: paymentsTable.id });

  if (devUpdated.length === 0) {
    req.log.info({ paymentId }, "[DEV] Payment already processed — skipping duplicate activation");
    res.redirect(returnUrl);
    return;
  }

  // Auto-activate boost
  const isDevBoost = payment.listingId && (
    payment.type === "sponsored_banner" || payment.type === "top_category" || payment.type === "both_boosts"
  );
  if (isDevBoost) {
    const durationDays = payment.reference ? parseInt(payment.reference, 10) : 7;
    const featuredUntil = new Date();
    featuredUntil.setDate(featuredUntil.getDate() + durationDays);

    const listingUpdate =
      payment.type === "both_boosts"
        ? { isFeatured: true, isTopCategory: true, featuredUntil }
        : payment.type === "sponsored_banner"
          ? { isFeatured: true,    featuredUntil }
          : { isTopCategory: true, featuredUntil };

    await db
      .update(listingsTable)
      .set(listingUpdate)
      .where(eq(listingsTable.id, payment.listingId!));
  }

  if (payment.listingId && payment.type === "dealer_radius") {
    const km = payment.reference ? parseInt(payment.reference, 10) : null;
    const dealerRadiusKm = (km !== null && !isNaN(km) && km > 0) ? km : null;
    await db
      .update(listingsTable)
      .set({ dealerRadiusKm })
      .where(eq(listingsTable.id, payment.listingId));
  }

  req.log.info({ paymentId }, "[DEV] Payment auto-completed");
  res.redirect(returnUrl);
});

// GET /payments/mobile-money/status/:paymentId
router.get("/payments/mobile-money/status/:paymentId", requireAuth, async (req, res): Promise<void> => {
  const user      = (req as AuthenticatedRequest).user;
  const paymentId = parseInt(req.params.paymentId as string, 10);
  if (isNaN(paymentId)) { res.status(400).json({ error: "Invalid paymentId" }); return; }

  const [payment] = await db
    .select()
    .from(paymentsTable)
    .where(and(eq(paymentsTable.id, paymentId), eq(paymentsTable.userId, user.id)))
    .limit(1);

  if (!payment) { res.status(404).json({ error: "Payment not found" }); return; }
  res.json(payment);
});

// GET /payments/my
router.get("/payments/my", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const payments = await db
    .select()
    .from(paymentsTable)
    .where(eq(paymentsTable.userId, user.id))
    .orderBy(paymentsTable.createdAt);

  res.json(payments);
});

export default router;
