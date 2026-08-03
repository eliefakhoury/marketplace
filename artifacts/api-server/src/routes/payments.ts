import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, paymentsTable, listingsTable } from "@workspace/db";
import { PayListingFeeBody, PayPremiumFeatureBody } from "@workspace/api-zod";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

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
