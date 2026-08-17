import { Router, type IRouter } from "express";
import { eq, or, desc, and, ne } from "drizzle-orm";
import { db, bookingsTable, listingsTable, usersTable, dealersTable, dealerStaffTable, dealerBlockedSlotsTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";
import { sendSms } from "../lib/twilio.js";

const router: IRouter = Router();

/** Returns true when dt falls within the dealer's opening hours for that weekday. */
function isWithinOpeningHours(openingHoursJson: string | null | undefined, dt: Date): boolean {
  if (!openingHoursJson) return true; // no hours configured → always open
  try {
    const hours: Array<{ day: string; open: boolean; from: string; to: string }> = JSON.parse(openingHoursJson);
    // JS Date.getDay(): 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
    const dayNames = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    const dayName  = dayNames[dt.getDay()];
    const row      = hours.find(h => h.day === dayName);
    if (!row || !row.open) return false; // closed on this day
    const t = dt.toTimeString().slice(0, 5); // HH:MM
    return t >= row.from && t < row.to;
  } catch { return true; }
}


// POST /bookings — buyer creates a booking (either listing-level or dealer-level)
router.post("/bookings", requireAuth, async (req, res): Promise<void> => {
  const buyer = (req as AuthenticatedRequest).user;
  const { listingId, dealerId, scheduledAt, note, bookingKind, rentalDays, rentalMode, rentalEndDate: clientEndDate } = req.body as {
    listingId?: number;
    dealerId?: number;
    scheduledAt: string;
    note?: string;
    bookingKind?: string;   // 'visit' (default) | 'rental'
    rentalDays?: number;    // rental only
    rentalMode?: string;    // rental only — 'driver' | 'pickup' | 'delivery'
    rentalEndDate?: string; // rental only — client-local calendar date YYYY-MM-DD
  };

  if (!scheduledAt) { res.status(400).json({ error: "scheduledAt is required" }); return; }
  if (!listingId && !dealerId) { res.status(400).json({ error: "listingId or dealerId is required" }); return; }
  if (bookingKind !== undefined && bookingKind !== 'visit' && bookingKind !== 'rental') {
    res.status(400).json({ error: "bookingKind must be 'visit' or 'rental'" }); return;
  }
  if (bookingKind !== 'rental' && (rentalDays !== undefined || rentalMode !== undefined || clientEndDate !== undefined)) {
    res.status(400).json({ error: "rentalDays/rentalMode/rentalEndDate are only valid with bookingKind 'rental'" }); return;
  }
  if (bookingKind === 'rental') {
    if (!Number.isInteger(rentalDays) || rentalDays! < 1 || rentalDays! > 365) {
      res.status(400).json({ error: "rentalDays must be an integer between 1 and 365" }); return;
    }
    if (!rentalMode || !['driver', 'pickup', 'delivery'].includes(rentalMode)) {
      res.status(400).json({ error: "rentalMode must be 'driver', 'pickup' or 'delivery'" }); return;
    }
    if (clientEndDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(clientEndDate)) {
      res.status(400).json({ error: "rentalEndDate must be YYYY-MM-DD" }); return;
    }
    if (!listingId) { res.status(400).json({ error: "listingId is required for rental bookings" }); return; }
  }

  let sellerId: number;

  if (listingId) {
    const listing = await db.query.listingsTable.findFirst({ where: eq(listingsTable.id, listingId) });
    if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
    if (listing.userId === buyer.id) { res.status(400).json({ error: "Cannot book your own listing" }); return; }
    if (bookingKind === 'rental' && listing.listingType !== 'rental' && listing.listingType !== 'both') {
      res.status(400).json({ error: "This listing is not available for rental" }); return;
    }
    sellerId = listing.userId;
  } else {
    const dealer = await db.query.dealersTable.findFirst({ where: eq(dealersTable.id, dealerId!) });
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    if (dealer.userId === buyer.id) { res.status(400).json({ error: "Cannot book your own dealership" }); return; }
    sellerId = dealer.userId;
  }

  // Block check — reject if the dealer has blocked that date
  const dateOnly = new Date(scheduledAt).toISOString().slice(0, 10); // YYYY-MM-DD
  // Resolve the dealer row's id (the listing path uses userId → dealer.id)
  let resolvedDealerId: number | null = null;
  if (dealerId !== undefined) {
    resolvedDealerId = dealerId;
  } else {
    const dealerRow = await db.query.dealersTable.findFirst({ where: eq(dealersTable.userId, sellerId) });
    resolvedDealerId = dealerRow?.id ?? null;
  }
  if (resolvedDealerId !== null) {
    const allBlocks = await db.select({
      id: dealerBlockedSlotsTable.id,
      startTime: dealerBlockedSlotsTable.startTime,
      endTime:   dealerBlockedSlotsTable.endTime,
    })
      .from(dealerBlockedSlotsTable)
      .where(and(
        eq(dealerBlockedSlotsTable.dealerId, resolvedDealerId),
        eq(dealerBlockedSlotsTable.date, dateOnly),
      ));

    const bookingTime = new Date(scheduledAt).toTimeString().slice(0, 5); // HH:MM

    const isBlockedBySlot = allBlocks.some(bl => {
      if (bl.startTime == null) return true;                           // full-day block
      return bookingTime >= bl.startTime && bookingTime < bl.endTime!; // overlapping time slot
    });

    if (isBlockedBySlot) {
      const hasFullDay = allBlocks.some(bl => bl.startTime == null);
      res.status(409).json({
        error: 'DATE_BLOCKED',
        message: hasFullDay
          ? "Ce jour n'est pas disponible pour la prise de rendez-vous. Veuillez choisir une autre date."
          : "Ce créneau horaire n'est pas disponible. Veuillez choisir un autre horaire.",
      });
      return;
    }
  }

  // Opening hours enforcement — check main dealer and any branch that has it enabled
  if (resolvedDealerId !== null) {
    const [dealerRow] = await db
      .select({ openingHours: dealersTable.openingHours, displayOptions: dealersTable.displayOptions, branches: dealersTable.branches })
      .from(dealersTable)
      .where(eq(dealersTable.id, resolvedDealerId))
      .limit(1);

    if (dealerRow) {
      const bookingDt = new Date(scheduledAt);
      let blocked = false;
      let message = '';

      // Main location check
      const dispOpts = dealerRow.displayOptions ? (() => { try { return JSON.parse(dealerRow.displayOptions!); } catch { return {}; } })() : {};
      if (dispOpts.blockOutsideHours === true && !isWithinOpeningHours(dealerRow.openingHours, bookingDt)) {
        blocked = true;
        message = "Ce créneau est en dehors des horaires d'ouverture du concessionnaire. Veuillez choisir un autre horaire.";
      }

      // Branch-level check — if a branchId was sent and that branch has blockOutsideHours enabled
      if (!blocked) {
        const branchId = (req.body as any).branchId as string | undefined;
        if (branchId && dealerRow.branches) {
          try {
            const branches: Array<{ id: string; openingHours?: string; blockOutsideHours?: boolean }> = JSON.parse(dealerRow.branches);
            const branch = branches.find(b => b.id === branchId);
            if (branch?.blockOutsideHours && !isWithinOpeningHours(branch.openingHours ?? null, bookingDt)) {
              blocked = true;
              message = "Ce créneau est en dehors des horaires d'ouverture de cette succursale. Veuillez choisir un autre horaire.";
            }
          } catch { /* ignore parse errors */ }
        }
      }

      if (blocked) {
        res.status(409).json({ error: 'OUTSIDE_OPENING_HOURS', message });
        return;
      }
    }
  }

  // Structured rental fields (legacy clients only send the note — fall back to its prefix)
  const isRentalBooking = bookingKind === 'rental' || (note?.startsWith('📋 Demande de location') ?? false);
  const safeRentalDays = isRentalBooking && Number.isInteger(rentalDays) && rentalDays! > 0 && rentalDays! <= 365
    ? rentalDays! : null;
  const safeRentalMode = isRentalBooking && rentalMode && ['driver', 'pickup', 'delivery'].includes(rentalMode)
    ? rentalMode : null;
  let rentalEndDate: string | null = null;
  if (safeRentalDays) {
    // Prefer the client's calendar end date (avoids UTC day-boundary drift for users east/west of UTC),
    // as long as it is plausible: within ±1 day of scheduledAt + rentalDays computed in UTC.
    const utcEnd = new Date(scheduledAt);
    utcEnd.setUTCDate(utcEnd.getUTCDate() + safeRentalDays);
    if (clientEndDate) {
      const deltaDays = Math.abs((new Date(clientEndDate + 'T00:00:00Z').getTime() - Date.UTC(utcEnd.getUTCFullYear(), utcEnd.getUTCMonth(), utcEnd.getUTCDate())) / 86400000);
      if (deltaDays > 1) { res.status(400).json({ error: "rentalEndDate does not match scheduledAt + rentalDays" }); return; }
      rentalEndDate = clientEndDate;
    } else {
      rentalEndDate = utcEnd.toISOString().slice(0, 10);
    }
  }

  const [booking] = await db.insert(bookingsTable).values({
    listingId: listingId ?? null,
    dealerId:  dealerId ?? null,
    buyerId:   buyer.id,
    sellerId,
    scheduledAt: new Date(scheduledAt),
    note: note ?? null,
    status: "pending",
    bookingKind: isRentalBooking ? 'rental' : 'visit',
    rentalDays: safeRentalDays,
    rentalMode: safeRentalMode,
    rentalEndDate,
  }).returning();

  // Notify seller of the new booking request
  const scheduledDate = new Date(scheduledAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  createNotification({
    userId: sellerId,
    type: "booking_request",
    title: isRentalBooking ? `Nouvelle demande de location` : `Nouvelle demande de rendez-vous`,
    body: isRentalBooking
      ? `${buyer.name ?? buyer.phone} souhaite louer un véhicule à partir du ${scheduledDate}.${note ? ` Note : ${note.slice(0, 80)}` : ''}`
      : `${buyer.name ?? buyer.phone} souhaite un rendez-vous le ${scheduledDate}.${note ? ` Note : ${note.slice(0, 80)}` : ''}`,
    url: isRentalBooking ? `/dealer/dashboard?tab=location` : `/account?tab=rendez-vous`,
  }).catch(() => {});

  // Confirm to the buyer that their request was received
  createNotification({
    userId: buyer.id,
    type: "booking_request",
    title: isRentalBooking ? `Demande de location envoyée ✓` : `Demande de rendez-vous envoyée ✓`,
    body: isRentalBooking
      ? `Votre demande de location a bien été transmise. Vous serez notifié(e) dès que le loueur confirme.`
      : `Votre demande pour le ${scheduledDate} a bien été transmise. Vous serez notifié(e) dès confirmation.`,
    url: isRentalBooking ? `/account?tab=locations` : `/account?tab=rendez-vous`,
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

  // Attach seller branch (which branch/location the seller is assigned to at this dealer)
  const dealerIds = [...new Set(rows.map(r => r.booking.dealerId).filter(Boolean))] as number[];
  const staffRows = dealerIds.length
    ? await db
        .select({ userId: dealerStaffTable.userId, dealerId: dealerStaffTable.dealerId, branch: dealerStaffTable.branch })
        .from(dealerStaffTable)
        .where(or(...dealerIds.map(did => eq(dealerStaffTable.dealerId, did))))
    : [];
  // Map sellerId+dealerId → branch
  const sellerBranchMap: Record<string, string | null> = {};
  for (const r of staffRows) {
    sellerBranchMap[`${r.userId}:${r.dealerId}`] = r.branch ?? null;
  }

  // Attach driver info for rental-with-driver bookings
  const driverStaffIds = [...new Set(rows.map(r => r.booking.driverStaffId).filter(Boolean))] as number[];
  let driverMap: Record<number, { staffId: number; userId: number; name: string | null }> = {};
  if (driverStaffIds.length) {
    const drivers = await db
      .select({ staffId: dealerStaffTable.id, userId: dealerStaffTable.userId, name: usersTable.name })
      .from(dealerStaffTable)
      .leftJoin(usersTable, eq(dealerStaffTable.userId, usersTable.id))
      .where(or(...driverStaffIds.map(did => eq(dealerStaffTable.id, did))));
    driverMap = Object.fromEntries(drivers.map(d => [d.staffId, { staffId: d.staffId, userId: d.userId, name: d.name }]));
  }

  const result = rows.map(r => ({
    ...r.booking,
    listing:      r.listing ?? null,
    dealer:       r.dealer  ?? null,
    buyer:        r.buyer,
    seller:       sellerMap[r.booking.sellerId] ?? null,
    sellerBranch: sellerBranchMap[`${r.booking.sellerId}:${r.booking.dealerId}`] ?? null,
    driver:       r.booking.driverStaffId ? (driverMap[r.booking.driverStaffId] ?? null) : null,
    role:         r.booking.buyerId === user.id ? "buyer" : "seller",
  }));

  res.json(result);
});

// PATCH /bookings/:id — confirm, cancel, or update driver/pickup-time (seller-only)
router.patch("/bookings/:id", requireAuth, async (req, res): Promise<void> => {
  const user    = (req as AuthenticatedRequest).user;
  const id      = Number(req.params.id);
  const { status, sellerNote, driverStaffId, pickupTime } = req.body as {
    status?: "confirmed" | "cancelled";
    sellerNote?: string;
    driverStaffId?: number | null;
    pickupTime?: string | null;
  };

  if (status !== undefined && !["confirmed", "cancelled"].includes(status)) {
    res.status(400).json({ error: "status must be confirmed or cancelled" }); return;
  }
  if (status === undefined && sellerNote === undefined && driverStaffId === undefined && pickupTime === undefined) {
    res.status(400).json({ error: "Nothing to update" }); return;
  }

  const booking = await db.query.bookingsTable.findFirst({ where: eq(bookingsTable.id, id) });
  if (!booking) { res.status(404).json({ error: "Booking not found" }); return; }
  if (booking.buyerId !== user.id && booking.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  // The party who did NOT propose must confirm. Legacy rows (proposedBy null)
  // were proposed by the buyer, so the seller confirms.
  const proposer = booking.proposedBy ?? booking.buyerId;
  const confirmer = proposer === booking.buyerId ? booking.sellerId : booking.buyerId;
  if (status === "confirmed" && confirmer !== user.id) {
    res.status(403).json({ error: proposer === booking.buyerId ? "Only the seller can confirm" : "Seul l'acheteur peut confirmer ce rendez-vous" }); return;
  }

  // Seller-only fields
  if ((sellerNote !== undefined || driverStaffId !== undefined || pickupTime !== undefined) && booking.sellerId !== user.id) {
    res.status(403).json({ error: "Seul le vendeur peut modifier ces champs" }); return;
  }
  const setData: Record<string, unknown> = {};
  if (status !== undefined) setData.status = status;
  if (typeof sellerNote === 'string') setData.sellerNote = sellerNote.trim().slice(0, 500);
  if (driverStaffId !== undefined) setData.driverStaffId = driverStaffId ?? null;
  if (pickupTime !== undefined) setData.pickupTime = typeof pickupTime === 'string' ? pickupTime.trim().slice(0, 10) : null;

  const [updated] = await db
    .update(bookingsTable)
    .set(setData)
    .where(eq(bookingsTable.id, id))
    .returning();

  // Notify buyer when seller confirms; notify seller when buyer cancels; notify buyer when seller cancels
  try {
    if (status === undefined) throw new Error("note-only update — no notification");
    const isRental = booking.bookingKind === 'rental' || (booking.note?.startsWith('📋 Demande de location') ?? false);
    const buyerTab  = isRental ? `/account?tab=locations`     : `/account?tab=rendez-vous`;
    const sellerTab = isRental ? `/dealer/dashboard?tab=location` : `/account?tab=rendez-vous`;
    if (status === "confirmed" && booking.buyerId !== user.id) {
      await createNotification({
        userId: booking.buyerId,
        type: "booking_request",
        title: isRental ? "Location confirmée ✓" : "Rendez-vous confirmé ✓",
        body:  isRental
          ? "Votre réservation de location a été confirmée par le loueur. Consultez vos locations pour les détails."
          : "Votre rendez-vous a été confirmé par le vendeur.",
        url: buyerTab,
      });
    } else if (status === "cancelled" && booking.sellerId !== user.id) {
      await createNotification({
        userId: booking.sellerId,
        type: "booking_request",
        title: isRental ? "Location annulée par le client" : "Rendez-vous annulé par l'acheteur",
        body:  isRental
          ? "Un client a annulé sa demande de location."
          : "Un rendez-vous a été annulé par l'acheteur.",
        url: sellerTab,
      });
    } else if (status === "cancelled" && booking.sellerId === user.id) {
      await createNotification({
        userId: booking.buyerId,
        type: "booking_request",
        title: isRental ? "Location non confirmée" : "Rendez-vous annulé",
        body:  isRental
          ? "Votre demande de location n'a pas pu être confirmée par le loueur. Vous pouvez soumettre une nouvelle demande."
          : "Le vendeur a annulé votre rendez-vous. Vous pouvez en planifier un nouveau.",
        url: buyerTab,
      });
    }
  } catch { /* non-critical */ }

  // SMS notifications — fire-and-forget, never block the response
  void (async () => {
    try {
      if (status === undefined) return;
      const isSellerAction = booking.sellerId === user.id;
      if (!isSellerAction) return; // only send SMS for seller-initiated changes

      const buyer = await db.query.usersTable.findFirst({
        where: eq(usersTable.id, booking.buyerId),
        columns: { phone: true, name: true },
      });
      if (!buyer?.phone) return;

      // Detect rental booking from structured note prefix
      const isRental = booking.bookingKind === 'rental' || (booking.note?.startsWith('📋 Demande de location') ?? false);

      // Extract useful lines from rental note for the SMS
      let rentalDetails = '';
      if (isRental && booking.note) {
        const noteLines = booking.note.split('\n');
        const modeLine  = noteLines.find(l => l.startsWith('👤') || l.startsWith('🏢') || l.startsWith('🚚')) ?? '';
        const startLine = noteLines.find(l => l.startsWith('📅 Début')) ?? '';
        const endLine   = noteLines.find(l => l.startsWith('📅 Fin'))   ?? '';
        const priceLine = noteLines.find(l => l.startsWith('💰'))        ?? '';
        const parts = [modeLine, startLine, endLine, priceLine].filter(Boolean);
        if (parts.length) rentalDetails = '\n' + parts.join('\n');
      }

      // Fetch driver name if one was assigned in this same PATCH
      let driverLine = '';
      const effectiveDriverStaffId = (setData.driverStaffId as number | null | undefined) ?? booking.driverStaffId;
      if (effectiveDriverStaffId) {
        const driverStaff = await db.query.dealerStaffTable.findFirst({ where: eq(dealerStaffTable.id, effectiveDriverStaffId) });
        if (driverStaff) {
          const driverUser = await db.query.usersTable.findFirst({ where: eq(usersTable.id, driverStaff.userId), columns: { name: true } });
          if (driverUser?.name) driverLine = `\n🧑‍✈️ Chauffeur : ${driverUser.name}`;
        }
      }
      const pickupLine = (setData.pickupTime ?? booking.pickupTime) ? `\n⏰ Heure de prise en charge : ${setData.pickupTime ?? booking.pickupTime}` : '';

      if (status === 'confirmed') {
        const subject = isRental ? 'Votre demande de location' : 'Votre rendez-vous';
        await sendSms(
          buyer.phone,
          `AutoMoto — ${subject} a été confirmé.${rentalDetails}${driverLine}${pickupLine}\n\nPour toute question, contactez directement le vendeur.`
        );
      } else if (status === 'cancelled') {
        const subject = isRental ? 'Votre demande de location' : 'Votre rendez-vous';
        await sendSms(
          buyer.phone,
          `AutoMoto — ${subject} n'a pas pu être confirmé par le vendeur. Vous pouvez le contacter directement ou soumettre une nouvelle demande.`
        );
      }
    } catch { /* non-critical — SMS failure must never affect the API response */ }
  })();

  res.json(updated);
});

// PATCH /bookings/:id/driver-en-route — assigned driver signals they're heading to the client
router.patch("/bookings/:id/driver-en-route", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id   = Number(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const booking = await db.query.bookingsTable.findFirst({ where: eq(bookingsTable.id, id) });
  if (!booking)             { res.status(404).json({ error: "Booking not found" }); return; }
  if (!booking.driverStaffId) { res.status(400).json({ error: "No driver assigned to this booking" }); return; }
  if (booking.status !== "confirmed") { res.status(400).json({ error: "Booking is not confirmed" }); return; }

  // Verify the requester is the assigned driver
  const driverStaff = await db.query.dealerStaffTable.findFirst({ where: eq(dealerStaffTable.id, booking.driverStaffId) });
  if (!driverStaff || driverStaff.userId !== user.id) {
    res.status(403).json({ error: "Vous n'êtes pas le chauffeur assigné à cette réservation" }); return;
  }

  const [updated] = await db
    .update(bookingsTable)
    .set({ driverStatus: "en_route" })
    .where(eq(bookingsTable.id, id))
    .returning();

  // Notify buyer — fire-and-forget
  void (async () => {
    try {
      const [buyer, driverUser] = await Promise.all([
        db.query.usersTable.findFirst({ where: eq(usersTable.id, booking.buyerId), columns: { phone: true } }),
        db.query.usersTable.findFirst({ where: eq(usersTable.id, driverStaff.userId), columns: { name: true } }),
      ]);
      const driverName = driverUser?.name ?? "Votre chauffeur";
      await createNotification({
        userId: booking.buyerId,
        type: "booking_request",
        title: "Votre chauffeur est en route 🚗",
        body: `${driverName} est en route pour vous prendre en charge. Préparez-vous !`,
      });
      if (buyer?.phone) {
        await sendSms(buyer.phone, `AutoMoto — ${driverName} est en route pour vous prendre en charge. Préparez-vous !`);
      }
    } catch { /* non-critical */ }
  })();

  res.json(updated);
});

// GET /bookings/:id/ics — downloadable calendar invite (participants only)
router.get("/bookings/:id/ics", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const id = Number(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const booking = await db.query.bookingsTable.findFirst({ where: eq(bookingsTable.id, id) });
  if (!booking) { res.status(404).json({ error: "Booking not found" }); return; }
  if (booking.buyerId !== user.id && booking.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  let title = "Rendez-vous AutoMoto";
  if (booking.listingId) {
    const listing = await db.query.listingsTable.findFirst({ where: eq(listingsTable.id, booking.listingId) });
    if (listing) title = `Rendez-vous — ${listing.title}`;
  } else if (booking.dealerId) {
    const dealer = await db.query.dealersTable.findFirst({ where: eq(dealersTable.id, booking.dealerId) });
    if (dealer) title = `Rendez-vous — ${dealer.name}`;
  }

  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = new Date(booking.scheduledAt);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AutoMoto//Bookings//FR",
    "BEGIN:VEVENT",
    `UID:automoto-booking-${booking.id}@automoto`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${esc(title)}`,
    ...(booking.note ? [`DESCRIPTION:${esc(booking.note)}`] : []),
    `STATUS:${booking.status === "confirmed" ? "CONFIRMED" : "TENTATIVE"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="rendez-vous-${booking.id}.ics"`);
  res.send(ics);
});

// GET /bookings/rental-unavailable?listingId=X — public; returns blocked date ranges from confirmed/pending rental bookings
router.get("/bookings/rental-unavailable", async (req, res): Promise<void> => {
  const listingId = Number(req.query.listingId);
  if (!listingId) { res.status(400).json({ error: "listingId required" }); return; }

  const rows = await db
    .select({
      scheduledAt:   bookingsTable.scheduledAt,
      note:          bookingsTable.note,
      bookingKind:   bookingsTable.bookingKind,
      rentalDays:    bookingsTable.rentalDays,
      rentalEndDate: bookingsTable.rentalEndDate,
    })
    .from(bookingsTable)
    .where(and(eq(bookingsTable.listingId, listingId), ne(bookingsTable.status, "cancelled")));

  const ranges = rows
    .filter(r => r.bookingKind === "rental" || r.note?.startsWith("📋 Demande de location"))
    .map(r => {
      const start = r.scheduledAt.toISOString().slice(0, 10);
      if (r.rentalEndDate) return { start, end: r.rentalEndDate };
      // Legacy rows without structured fields — parse the note
      const match = r.note?.match(/\((\d+) jour/);
      const days  = match ? parseInt(match[1]) : 1;
      const endDt = new Date(start + "T12:00:00");
      endDt.setDate(endDt.getDate() + days);
      return { start, end: endDt.toISOString().slice(0, 10) };
    });

  res.json(ranges);
});

export default router;
