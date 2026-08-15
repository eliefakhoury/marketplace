import { Router, type IRouter } from "express";
import { eq, or, desc } from "drizzle-orm";
import { db, bookingsTable, listingsTable, usersTable, dealersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";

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

  // Notify seller of the new booking request
  const scheduledDate = new Date(scheduledAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  createNotification({
    userId: sellerId,
    type: "booking_request",
    title: `Nouvelle demande de rendez-vous`,
    body: `${buyer.name ?? buyer.phone} souhaite un rendez-vous le ${scheduledDate}.${note ? ` Note : ${note.slice(0, 80)}` : ''}`,
    url: `/account?tab=rendez-vous`,
  }).catch(() => {});

  // Confirm to the buyer that their request was received
  createNotification({
    userId: buyer.id,
    type: "booking_request",
    title: `Demande de rendez-vous envoyée ✓`,
    body: `Votre demande pour le ${scheduledDate} a bien été transmise. Vous serez notifié(e) dès confirmation.`,
    url: `/account?tab=rendez-vous`,
  }).catch(() => {});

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
        id:    usersTable.id,
        name:  usersTable.name,
        phone: usersTable.phone,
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
  const { status, sellerNote } = req.body as { status: "confirmed" | "cancelled"; sellerNote?: string };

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

  const setData: Record<string, unknown> = { status };
  if (typeof sellerNote === 'string') setData.sellerNote = sellerNote.trim().slice(0, 500);

  const [updated] = await db
    .update(bookingsTable)
    .set(setData)
    .where(eq(bookingsTable.id, id))
    .returning();

  // Notify buyer when seller confirms; notify seller when buyer cancels; notify buyer when seller cancels
  try {
    const { createNotification } = await import("../lib/notifications.js");
    if (status === "confirmed" && booking.buyerId !== user.id) {
      await createNotification({ userId: booking.buyerId, type: "booking_request", title: "Rendez-vous confirmé", body: "Votre rendez-vous a été confirmé par le vendeur." });
    } else if (status === "cancelled" && booking.sellerId !== user.id) {
      await createNotification({ userId: booking.sellerId, type: "booking_request", title: "Rendez-vous annulé", body: "Un rendez-vous a été annulé par l'acheteur." });
    } else if (status === "cancelled" && booking.sellerId === user.id) {
      // Seller cancels — notify the buyer
      await createNotification({ userId: booking.buyerId, type: "booking_request", title: "Rendez-vous annulé", body: "Le vendeur a annulé votre rendez-vous. Vous pouvez en planifier un nouveau." });
    }
  } catch { /* non-critical — log silently */ }

  res.json(updated);
});

export default router;
