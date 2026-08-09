import { Router, type IRouter } from "express";
import { eq, or, desc } from "drizzle-orm";
import { db, bookingsTable, listingsTable, usersTable, dealersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";

const router: IRouter = Router();

// POST /bookings — buyer creates a booking (either listing-level or dealer-level)
router.post("/bookings", requireAuth, async (req, res): Promise<void> => {
  const buyer = (req as AuthenticatedRequest).user;
  const { listingId, dealerId, scheduledAt, note } = req.body as {
    listingId?: number;
    dealerId?: number;
    scheduledAt: string;
    note?: string;
  };

  if (!scheduledAt) { res.status(400).json({ error: "scheduledAt is required" }); return; }
  if (!listingId && !dealerId) { res.status(400).json({ error: "listingId or dealerId is required" }); return; }

  let sellerId: number;

  if (listingId) {
    const listing = await db.query.listingsTable.findFirst({ where: eq(listingsTable.id, listingId) });
    if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
    if (listing.userId === buyer.id) { res.status(400).json({ error: "Cannot book your own listing" }); return; }
    sellerId = listing.userId;
  } else {
    const dealer = await db.query.dealersTable.findFirst({ where: eq(dealersTable.id, dealerId!) });
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    if (dealer.userId === buyer.id) { res.status(400).json({ error: "Cannot book your own dealership" }); return; }
    sellerId = dealer.userId;
  }

  const [booking] = await db.insert(bookingsTable).values({
    listingId: listingId ?? null,
    dealerId:  dealerId ?? null,
    buyerId:   buyer.id,
    sellerId,
    scheduledAt: new Date(scheduledAt),
    note: note ?? null,
    status: "pending",
  }).returning();

  res.status(201).json(booking);
});

// GET /bookings/my — all bookings where user is buyer or seller
router.get("/bookings/my", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  const rows = await db
    .select({
      booking: bookingsTable,
      listing: {
        id:    listingsTable.id,
        title: listingsTable.title,
        make:  listingsTable.make,
        model: listingsTable.model,
        year:  listingsTable.year,
      },
      dealer: {
        id:   dealersTable.id,
        name: dealersTable.name,
      },
      buyer: {
        id:   usersTable.id,
        name: usersTable.name,
      },
    })
    .from(bookingsTable)
    .leftJoin(listingsTable, eq(bookingsTable.listingId, listingsTable.id))
    .leftJoin(dealersTable,  eq(bookingsTable.dealerId,  dealersTable.id))
    .innerJoin(usersTable,   eq(bookingsTable.buyerId,   usersTable.id))
    .where(or(eq(bookingsTable.buyerId, user.id), eq(bookingsTable.sellerId, user.id)))
    .orderBy(desc(bookingsTable.scheduledAt));

  // Attach seller info
  const sellerIds = [...new Set(rows.map(r => r.booking.sellerId))];
  let sellerMap: Record<number, { id: number; name: string | null }> = {};
  if (sellerIds.length) {
    const sellers = await db
      .select({ id: usersTable.id, name: usersTable.name })
      .from(usersTable)
      .where(or(...sellerIds.map(id => eq(usersTable.id, id))));
    sellerMap = Object.fromEntries(sellers.map(s => [s.id, s]));
  }

  const result = rows.map(r => ({
    ...r.booking,
    listing: r.listing ?? null,
    dealer:  r.dealer  ?? null,
    buyer:   r.buyer,
    seller:  sellerMap[r.booking.sellerId] ?? null,
    role:    r.booking.buyerId === user.id ? "buyer" : "seller",
  }));

  res.json(result);
});

// PATCH /bookings/:id — confirm or cancel
router.patch("/bookings/:id", requireAuth, async (req, res): Promise<void> => {
  const user    = (req as AuthenticatedRequest).user;
  const id      = Number(req.params.id);
  const { status } = req.body as { status: "confirmed" | "cancelled" };

  if (!["confirmed", "cancelled"].includes(status)) {
    res.status(400).json({ error: "status must be confirmed or cancelled" }); return;
  }

  const booking = await db.query.bookingsTable.findFirst({ where: eq(bookingsTable.id, id) });
  if (!booking) { res.status(404).json({ error: "Booking not found" }); return; }
  if (booking.buyerId !== user.id && booking.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (status === "confirmed" && booking.sellerId !== user.id) {
    res.status(403).json({ error: "Only the seller can confirm" }); return;
  }

  const [updated] = await db
    .update(bookingsTable)
    .set({ status })
    .where(eq(bookingsTable.id, id))
    .returning();

  res.json(updated);
});

export default router;
