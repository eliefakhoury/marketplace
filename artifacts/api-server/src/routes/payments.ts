import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, paymentsTable, listingsTable } from "@workspace/db";
import { PayListingFeeBody, PayPremiumFeatureBody } from "@workspace/api-zod";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { initiate, verifyWebhookSignature, parseWebhook, type MobileMoneyProvider } from "../lib/mobileMoney";

const router: IRouter = Router();

// POST /payments/listing-fee
router.post("/payments/listing-fee", requireAuth, async (req, res): Promise<void> => {
  const parsed = PayListingFeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = (req as AuthenticatedRequest).user;
  const { listingId, reference } = parsed.data;

  // Verify the listing belongs to this user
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
      amount: 10000, // 10,000 XOF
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
  const { listingId, featureType, durationDays = 7, reference } = parsed.data;

  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.userId, user.id)))
    .limit(1);

  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  // Pricing: sponsored_banner = 25,000 XOF, top_category = 15,000 XOF
  const amount = featureType === "sponsored_banner" ? 25000 : 15000;
  const featuredUntil = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

  await db
    .update(listingsTable)
    .set({
      ...(featureType === "sponsored_banner" ? { isFeatured: true, featuredUntil } : {}),
      ...(featureType === "top_category" ? { isTopCategory: true, featuredUntil } : {}),
    })
    .where(eq(listingsTable.id, listingId));

  const [payment] = await db
    .insert(paymentsTable)
    .values({
      userId: user.id,
      listingId,
      type: featureType,
      amount,
      currency: "XOF",
      status: "completed",
      reference,
    })
    .returning();

  res.json(payment);
});

// POST /payments/mobile-money/initiate
router.post("/payments/mobile-money/initiate", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const { listingId, provider, phone, amount, returnUrl } = req.body ?? {};

  if (!listingId || !provider || !phone || !amount) {
    res.status(400).json({ error: "listingId, provider, phone and amount are required" });
    return;
  }

  // Verify the listing belongs to this user
  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(and(eq(listingsTable.id, Number(listingId)), eq(listingsTable.userId, user.id)))
    .limit(1);

  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }

  // Create a pending payment record first so we have an ID for the aggregator
  const [payment] = await db
    .insert(paymentsTable)
    .values({
      userId:   user.id,
      listingId: Number(listingId),
      type:     "listing_fee",
      amount:   Number(amount),
      currency: "XOF",
      status:   "pending",
      provider: provider as MobileMoneyProvider,
      payerPhone: String(phone),
    })
    .returning();

  const baseUrl = `${req.protocol}://${req.get("host")}`;
  const result = await initiate({
    internalRef: String(payment.id),
    provider:    provider as MobileMoneyProvider,
    phone:       String(phone),
    amount:      Number(amount),
    description: `Publication annonce #${listingId} — AutoMoto`,
    notifyUrl:   `${baseUrl}/api/payments/mobile-money/webhook`,
    returnUrl:   returnUrl ?? `${baseUrl}/account`,
  });

  // Persist the aggregator reference
  await db
    .update(paymentsTable)
    .set({ externalRef: result.externalRef })
    .where(eq(paymentsTable.id, payment.id));

  req.log.info({ paymentId: payment.id, provider, externalRef: result.externalRef }, "Mobile money payment initiated");
  res.json({ paymentId: payment.id, externalRef: result.externalRef, redirectUrl: result.redirectUrl });
});

// POST /payments/mobile-money/webhook  (called by the aggregator, no auth)
router.post("/payments/mobile-money/webhook", async (req, res): Promise<void> => {
  const rawBody = JSON.stringify(req.body);
  const sig     = req.headers["x-token"] as string | undefined;

  if (!verifyWebhookSignature(rawBody, sig)) {
    res.status(401).json({ error: "Invalid signature" });
    return;
  }

  const payload = parseWebhook(req.body);
  if (!payload) { res.status(400).json({ error: "Unrecognised webhook shape" }); return; }

  // Find our payment by aggregator reference
  const [payment] = await db
    .select()
    .from(paymentsTable)
    .where(eq(paymentsTable.externalRef, payload.externalRef))
    .limit(1);

  if (!payment) { res.status(404).json({ error: "Payment not found" }); return; }

  await db
    .update(paymentsTable)
    .set({ status: payload.status, updatedAt: new Date() })
    .where(eq(paymentsTable.id, payment.id));

  req.log.info({ paymentId: payment.id, status: payload.status }, "Mobile money webhook processed");
  res.json({ ok: true });
});

// GET /payments/mobile-money/status/:paymentId
router.get("/payments/mobile-money/status/:paymentId", requireAuth, async (req, res): Promise<void> => {
  const user      = (req as AuthenticatedRequest).user;
  const paymentId = parseInt(req.params.paymentId, 10);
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
