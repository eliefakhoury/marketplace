/**
 * Inspector portal API — admin-only routes for technicians to manage
 * inspection bookings, complete the 18-point checklist, and upload
 * OBD scanner results.
 */
import { Router, type IRouter } from "express";
import { eq, desc, and } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, inspectionBookingsTable, listingsTable, usersTable } from "@workspace/db";
import { createNotification } from "../lib/notifications";
import { sendPushToUser } from "../lib/pushNotifications";
import { requireAdmin } from "../middlewares/auth";
import { ObjectStorageService } from "../lib/objectStorage";
import pino from "pino";

const router: IRouter = Router();
const logger = pino();
const objectStorage = new ObjectStorageService();

// Two user aliases: seller (via listing.userId) and requester (buyer who requested inspection)
const sellerAlias    = alias(usersTable, "seller");
const requesterAlias = alias(usersTable, "requester");

const BOOKING_SELECT = {
  id:                  inspectionBookingsTable.id,
  date:                inspectionBookingsTable.date,
  timeSlot:            inspectionBookingsTable.timeSlot,
  status:              inspectionBookingsTable.status,
  inspectorName:       inspectionBookingsTable.inspectorName,
  checklistJson:       inspectionBookingsTable.checklistJson,
  scannerResultUrl:    inspectionBookingsTable.scannerResultUrl,
  inspectorNotes:      inspectionBookingsTable.inspectorNotes,
  completedAt:         inspectionBookingsTable.completedAt,
  createdAt:           inspectionBookingsTable.createdAt,
  listingId:           inspectionBookingsTable.listingId,
  requesterId:         inspectionBookingsTable.requesterId,
  inspectionRequestId: inspectionBookingsTable.inspectionRequestId,
  listingTitle:        listingsTable.title,
  listingMake:         listingsTable.make,
  listingModel:        listingsTable.model,
  listingYear:         listingsTable.year,
  listingMileage:      listingsTable.mileage,
  listingFuel:         listingsTable.fuelType,
  listingImages:       listingsTable.images,
  sellerName:          sellerAlias.name,
  sellerPhone:         sellerAlias.phone,
  // Buyer who requested the inspection — most important for the technician
  requesterName:       requesterAlias.name,
  requesterPhone:      requesterAlias.phone,
};

// ── GET /inspector/bookings ──────────────────────────────────────────────────
// Returns all inspection bookings ordered by date desc + time, with listing
// and seller info joined.  Optional ?date=YYYY-MM-DD filter.
router.get("/inspector/bookings", requireAdmin, async (req, res): Promise<void> => {
  const { date, status } = req.query as { date?: string; status?: string };

  const conditions = [];
  if (date)   conditions.push(eq(inspectionBookingsTable.date, date));
  if (status) conditions.push(eq(inspectionBookingsTable.status, status));

  const rows = await db
    .select(BOOKING_SELECT)
    .from(inspectionBookingsTable)
    .leftJoin(listingsTable, eq(inspectionBookingsTable.listingId, listingsTable.id))
    .leftJoin(sellerAlias, eq(listingsTable.userId, sellerAlias.id))
    .leftJoin(requesterAlias, eq(inspectionBookingsTable.requesterId, requesterAlias.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(inspectionBookingsTable.createdAt));

  res.json(rows);
});

// ── GET /inspector/bookings/:id ──────────────────────────────────────────────
router.get("/inspector/bookings/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [row] = await db
    .select(BOOKING_SELECT)
    .from(inspectionBookingsTable)
    .leftJoin(listingsTable, eq(inspectionBookingsTable.listingId, listingsTable.id))
    .leftJoin(sellerAlias, eq(listingsTable.userId, sellerAlias.id))
    .leftJoin(requesterAlias, eq(inspectionBookingsTable.requesterId, requesterAlias.id))
    .where(eq(inspectionBookingsTable.id, id))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

// ── PATCH /inspector/bookings/:id ────────────────────────────────────────────
// Update status, checklist JSON, scanner image (base64 data-URL), notes, name.
router.patch("/inspector/bookings/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { status, checklistJson, scannerImageBase64, inspectorNotes, inspectorName } = req.body as {
    status?:             string;
    checklistJson?:      string;
    scannerImageBase64?: string;  // data-URL or raw base64
    inspectorNotes?:     string;
    inspectorName?:      string;
  };

  // Upload scanner result image if provided
  let scannerResultUrl: string | undefined;
  if (scannerImageBase64) {
    try {
      const raw  = scannerImageBase64.includes(",") ? scannerImageBase64.split(",")[1]! : scannerImageBase64;
      const buf  = Buffer.from(raw, "base64");
      const path = `inspections/${id}/scanner-${Date.now()}.jpg`;
      scannerResultUrl = await objectStorage.uploadBuffer(path, buf, "image/jpeg");
    } catch (err) {
      logger.warn({ err, bookingId: id }, "Failed to upload scanner image — skipping");
    }
  }

  const set: Record<string, unknown> = {};
  if (status !== undefined)           set.status         = status;
  if (checklistJson !== undefined)    set.checklistJson  = checklistJson;
  if (scannerResultUrl !== undefined) set.scannerResultUrl = scannerResultUrl;
  if (inspectorNotes !== undefined)   set.inspectorNotes = inspectorNotes;
  if (inspectorName  !== undefined)   set.inspectorName  = inspectorName;
  if (status === "completed")         set.completedAt    = new Date();
  if (status === "in_progress" && !set.completedAt) set.completedAt = null;

  if (Object.keys(set).length === 0) {
    res.status(400).json({ error: "Nothing to update" }); return;
  }

  await db.update(inspectionBookingsTable).set(set as any).where(eq(inspectionBookingsTable.id, id));

  const [updated] = await db
    .select(BOOKING_SELECT)
    .from(inspectionBookingsTable)
    .leftJoin(listingsTable, eq(inspectionBookingsTable.listingId, listingsTable.id))
    .leftJoin(sellerAlias, eq(listingsTable.userId, sellerAlias.id))
    .leftJoin(requesterAlias, eq(inspectionBookingsTable.requesterId, requesterAlias.id))
    .where(eq(inspectionBookingsTable.id, id))
    .limit(1);

  // Notify seller when inspection is completed
  if (status === "completed" && updated) {
    const sellerUserId = (updated as any).listing?.userId ?? (updated as any).user?.id;
    const listingId    = (updated as any).listing?.id ?? (updated as any).listingId;
    if (sellerUserId) {
      const notifPayload = {
        userId: sellerUserId,
        type:   "listing_approved" as const, // closest generic type
        title:  "🔍 Rapport d'inspection disponible",
        body:   `Le contrôle technique de votre véhicule est terminé. Consultez les résultats dans votre espace.`,
        url:    `/account?tab=annonces`,
      };
      Promise.allSettled([
        createNotification(notifPayload),
        sendPushToUser(sellerUserId, { title: notifPayload.title, body: notifPayload.body }),
      ]).catch(() => {});
    }
    void listingId; // suppress unused-var warning
  }

  res.json(updated);
});

export default router;
