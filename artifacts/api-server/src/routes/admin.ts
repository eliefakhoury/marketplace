import { Router, type IRouter } from "express";
import { eq, and, ilike, like, desc, count, sum, gte, lte, or, isNull, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, listingsTable, usersTable, dealersTable, dealerStaffTable, paymentsTable, listingFeesTable, reportsTable, siteSettingsTable, inspectionBookingsTable, dealerReviewsTable, searchAlertsTable, listingReportsTable, siteAnnouncementsTable, listingInspectionRequestsTable, disputesTable, vehicleMakesTable, vehicleModelsTable, discountCampaignsTable } from "@workspace/db";
import {
  AdminUpdateListingStatusBody,
  AdminUpdateUserBody,
  AdminUpdateDealerStatusBody,
  AdminGrantProAccessBody,
} from "@workspace/api-zod";
import { generateUniqueSlug } from "./dealers";
import { requireAdmin, requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { ObjectStorageService } from "../lib/objectStorage";
import { sendPushToUser } from "../lib/pushNotifications";
import { sendWebPushToUser } from "../lib/webPush";
import { sendSms } from "../lib/twilio";
import { createNotification } from "../lib/notifications";
import { parseNotifPrefs } from "../lib/notificationPrefs";
import { runAvailabilityCheck } from "../lib/listingAvailabilityChecker";

const VALID_DURATIONS = [7, 15, 30, 45, 60, 90] as const;

const router: IRouter = Router();

// GET /admin/listings
router.get("/admin/listings", requireAdmin, async (req, res): Promise<void> => {
  const status = (req.query.status as string) ?? "pending";
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;
  const q = (req.query.q as string)?.trim() || undefined;

  const isFeaturedFilter = req.query.isFeatured === "true" ? eq(listingsTable.isFeatured, true) : undefined;
  const statusFilter = status !== "all" ? eq(listingsTable.status, status as "pending" | "live" | "rejected") : undefined;
  const searchFilter = q
    ? sql`(${listingsTable.title} ILIKE ${'%' + q + '%'} OR ${listingsTable.make} ILIKE ${'%' + q + '%'} OR ${listingsTable.model} ILIKE ${'%' + q + '%'})`
    : undefined;
  const where = [statusFilter, searchFilter, isFeaturedFilter].filter(Boolean);
  const whereClause = where.length > 1 ? and(...(where as [typeof where[0], ...typeof where])) : where[0];

  const [listings, [{ cnt }]] = await Promise.all([
    db.select({ listing: listingsTable, seller: usersTable })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
      .where(whereClause)
      .orderBy(desc(listingsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(whereClause),
  ]);

  res.json({
    items: listings.map(r => ({
      ...r.listing,
      seller: r.seller ? { id: r.seller.id, phone: r.seller.phone, name: r.seller.name } : null,
    })),
    total: Number(cnt),
    page,
    limit,
  });
});

// POST /admin/listings/bulk-approve — approve multiple pending listings at once
router.post("/admin/listings/bulk-approve", requireAdmin, async (req, res): Promise<void> => {
  const ids: unknown = req.body?.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ error: "ids must be a non-empty array" }); return;
  }
  const numIds = ids.map(Number).filter(n => !isNaN(n) && n > 0);
  if (numIds.length === 0) { res.status(400).json({ error: "No valid ids" }); return; }

  const now = new Date();
  // Load pending listings to compute expiry per listing
  const listings = await db.select({
    id: listingsTable.id, userId: listingsTable.userId,
    title: listingsTable.title, durationDays: listingsTable.durationDays, expiresAt: listingsTable.expiresAt,
    notificationPrefs: usersTable.notificationPrefs,
  })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.userId, usersTable.id))
    .where(and(inArray(listingsTable.id, numIds), eq(listingsTable.status, "pending")));

  if (listings.length === 0) { res.json({ approved: 0, ids: [] }); return; }

  // Approve each listing individually (to set per-listing expiresAt)
  const approvedIds: number[] = [];
  await Promise.all(listings.map(async (l) => {
    const expiresAt = l.expiresAt ?? new Date(now.getTime() + (l.durationDays ?? 30) * 24 * 60 * 60 * 1000);
    await db.update(listingsTable)
      .set({ status: "live", expiresAt, rejectionReason: null })
      .where(eq(listingsTable.id, l.id));
    approvedIds.push(l.id);

    // Notify seller
    createNotification({
      userId: l.userId,
      type:   "listing_approved",
      title:  "✅ Annonce publiée",
      body:   `Votre annonce "${l.title}" a été approuvée et est maintenant visible.`,
      url:    `/listings/${l.id}`,
    }).catch(() => {});
  }));

  res.json({ approved: approvedIds.length, ids: approvedIds });
});

// PATCH /admin/listings/:id/status
router.patch("/admin/listings/:listingId/status", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const listingId = parseInt(raw, 10);
  if (isNaN(listingId)) { res.status(400).json({ error: "Invalid listingId" }); return; }

  const parsed = AdminUpdateListingStatusBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  // When approving, set expiresAt based on the listing's requested durationDays
  const approving = parsed.data.status === "live";
  let expiresAt: Date | undefined;
  if (approving) {
    const existing = await db.select({ durationDays: listingsTable.durationDays, expiresAt: listingsTable.expiresAt })
      .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
    if (existing[0] && !existing[0].expiresAt) {
      const days = existing[0].durationDays ?? 30;
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    }
  }

  const setFields: Record<string, unknown> = {
    rejectionReason: parsed.data.rejectionReason ?? null,
    ...(expiresAt ? { expiresAt } : {}),
  };
  if (parsed.data.status !== undefined) setFields.status = parsed.data.status;
  if (typeof (parsed.data as any).isFeatured === 'boolean') setFields.isFeatured = (parsed.data as any).isFeatured;

  const [updated] = await db.update(listingsTable)
    .set(setFields as any)
    .where(eq(listingsTable.id, listingId))
    .returning();

  if (!updated) { res.status(404).json({ error: "Listing not found" }); return; }
  req.log.info({ listingId, status: parsed.data.status, adminId: (req as AuthenticatedRequest).user.id }, "Listing status updated");

  // Fire push notifications to the seller — graceful degrade on any failure
  const newStatus = parsed.data.status;
  if (newStatus === "live" || newStatus === "rejected") {
    const isApproved = newStatus === "live";
    const pushPayload = isApproved
      ? {
          title: "✅ Votre annonce est en ligne !",
          body: `"${updated.title}" est maintenant visible par tous les acheteurs.`,
          url: `/listings/${updated.id}`,
        }
      : {
          title: "❌ Votre annonce a été rejetée",
          body: parsed.data.rejectionReason
            ? `"${updated.title}" — ${parsed.data.rejectionReason}`
            : `"${updated.title}" n'a pas pu être publiée.`,
          url: `/account?tab=annonces`,
        };

    // Check seller's notification preferences before sending push
    const sellerPrefsRow = await db.select({ notificationPrefs: usersTable.notificationPrefs })
      .from(usersTable).where(eq(usersTable.id, updated.userId)).limit(1).catch(() => []);
    const sellerPrefs = parseNotifPrefs(sellerPrefsRow[0]?.notificationPrefs ?? null);

    Promise.all([
      sellerPrefs.listing_approved
        ? sendPushToUser(updated.userId, pushPayload).catch((e) =>
            req.log.warn({ e, userId: updated.userId }, "expo push failed after status change"),
          )
        : Promise.resolve(),
      sellerPrefs.listing_approved
        ? sendWebPushToUser(updated.userId, pushPayload).catch((e) =>
            req.log.warn({ e, userId: updated.userId }, "web push failed after status change"),
          )
        : Promise.resolve(),
      // In-app notification always sent (not gated by push prefs)
      createNotification({
        userId: updated.userId,
        type: isApproved ? "listing_approved" : "listing_rejected",
        title: pushPayload.title,
        body: pushPayload.body,
        url: pushPayload.url,
      }),
    ]).catch(() => {});
  }

  // Dispatch search-alert notifications to matching users when a listing goes live
  if (newStatus === "live") {
    (async () => {
      try {
        const conditions: ReturnType<typeof eq>[] = [];
        if (updated.vehicleType) conditions.push(or(isNull(searchAlertsTable.vehicleType), eq(searchAlertsTable.vehicleType, updated.vehicleType))!);
        if (updated.make)        conditions.push(or(isNull(searchAlertsTable.make),        like(searchAlertsTable.make, `%${updated.make}%`))!);
        if (updated.model)       conditions.push(or(isNull(searchAlertsTable.model),       like(searchAlertsTable.model, `%${updated.model}%`))!);
        if (updated.condition)   conditions.push(or(isNull(searchAlertsTable.condition),   eq(searchAlertsTable.condition, updated.condition))!);
        if (updated.fuelType)    conditions.push(or(isNull(searchAlertsTable.fuelType),    eq(searchAlertsTable.fuelType, updated.fuelType))!);
        const priceNum = Number(updated.price ?? 0);
        if (priceNum > 0) {
          conditions.push(or(isNull(searchAlertsTable.minPrice), lte(searchAlertsTable.minPrice, priceNum))!);
          conditions.push(or(isNull(searchAlertsTable.maxPrice), gte(searchAlertsTable.maxPrice, priceNum))!);
        }

        const alerts = await db.select({
          userId: searchAlertsTable.userId,
          label:  searchAlertsTable.label,
        })
          .from(searchAlertsTable)
          .where(conditions.length > 0 ? and(...conditions) : undefined);

        // Deduplicate — one push per user regardless of how many alerts match
        const seen = new Set<number>();
        const recipients = alerts.filter(a => {
          if (a.userId === updated.userId) return false; // don't notify the seller
          if (seen.has(a.userId)) return false;
          seen.add(a.userId);
          return true;
        });

        if (recipients.length === 0) return;

        const pushPayload = {
          title: `🔔 Nouvelle annonce — ${updated.title}`,
          body: `${Number(updated.price).toLocaleString("fr-FR")} FCFA · ${updated.location ?? ""}`.trim(),
          url: `/listings/${updated.id}`,
        };

        await Promise.all(
          recipients.flatMap(r => [
            (async () => {
              const [u] = await db.select({ notificationPrefs: usersTable.notificationPrefs })
                .from(usersTable).where(eq(usersTable.id, r.userId)).limit(1);
              const prefs = parseNotifPrefs(u?.notificationPrefs);
              if (!prefs.search_alerts) return;
              await Promise.all([
                sendPushToUser(r.userId, pushPayload).catch(() => {}),
                sendWebPushToUser(r.userId, pushPayload).catch(() => {}),
                createNotification({ userId: r.userId, type: "search_alert", title: pushPayload.title, body: pushPayload.body, url: pushPayload.url }),
              ]);
            })(),
          ]),
        );

        req.log.info({ listingId, notified: recipients.length }, "Search-alert notifications sent");
      } catch (err) {
        req.log.warn({ err, listingId }, "Failed to dispatch search-alert notifications");
      }
    })();
  }

  // Notify interested dealers when a dealer-broadcast listing goes live
  if (newStatus === "live" && updated.dealerRadiusKm != null) {
    (async () => {
      try {
        const listingRadius = updated.dealerRadiusKm as number;

        // Match dealers who want new-listing alerts AND whose radius preference covers
        // the listing's broadcast radius (or have no radius filter = national interest)
        const dealers = await db
          .select({ userId: dealersTable.userId, phone: dealersTable.phone })
          .from(dealersTable)
          .where(
            and(
              eq(dealersTable.status, "approved"),
              eq(dealersTable.notifyNewListings, true),
              or(
                isNull(dealersTable.notifyRadiusKm),
                gte(dealersTable.notifyRadiusKm, listingRadius),
              ),
            ),
          );

        if (dealers.length === 0) return;

        const smsBody = `🚗 Nouveau véhicule diffusé — ${updated.title}\nPrix : ${Number(updated.price).toLocaleString("fr-FR")} FCFA · Rayon : ${listingRadius} km\nConsultez la place de marché AutoMoto pour faire une offre.`;
        const pushPayloadDealers = {
          title: `🚗 Nouveau véhicule — ${updated.title}`,
          body:  `${Number(updated.price).toLocaleString("fr-FR")} FCFA · ${listingRadius} km`,
          data:  { url: "/dealer/marketplace" },
        };

        await Promise.all(
          dealers.flatMap(d => [
            d.phone ? sendSms(d.phone, smsBody).catch(() => {}) : Promise.resolve(),
            d.userId ? sendPushToUser(d.userId, pushPayloadDealers).catch(() => {}) : Promise.resolve(),
          ]),
        );

        req.log.info({ listingId, notified: dealers.length }, "Dealer new-listing notifications sent");
      } catch (err) {
        req.log.warn({ err, listingId }, "Failed to send dealer new-listing notifications");
      }
    })();
  }

  res.json(updated);
});

// GET /admin/users
router.get("/admin/users", requireAdmin, async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;
  const search = (req.query.search ?? req.query.q) as string | undefined;

  const verifiedOnly = req.query.verified === "true";
  const bannedOnly   = req.query.banned === "true";
  const searchFilter = search
    ? or(ilike(usersTable.phone, `%${search}%`), ilike(usersTable.name, `%${search}%`))
    : undefined;
  const verifiedFilter = verifiedOnly ? sql`${usersTable.identityVerifiedAt} IS NOT NULL` : undefined;
  const bannedFilter   = bannedOnly   ? eq(usersTable.isBanned, true) : undefined;
  const rawFilters = [searchFilter, verifiedFilter, bannedFilter].filter(Boolean);
  const where = rawFilters.length > 1 ? and(...(rawFilters as [typeof rawFilters[0], ...typeof rawFilters])) : rawFilters[0];

  const userAlias = alias(usersTable, "u");
  const [users, [{ cnt }], listingCounts] = await Promise.all([
    db.select().from(usersTable).where(where).orderBy(desc(usersTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(usersTable).where(where),
    db.select({ userId: listingsTable.userId, cnt: count() })
      .from(listingsTable)
      .where(eq(listingsTable.status, "live"))
      .groupBy(listingsTable.userId),
  ]);

  const countByUser: Record<number, number> = {};
  for (const row of listingCounts) {
    if (row.userId != null) countByUser[row.userId] = Number(row.cnt);
  }

  // Pro access info for the page's users (owned dealership or staff membership)
  const pageUserIds = users.map(u => u.id);
  const proByUser: Record<number, { dealerId: number; dealerName: string; role: string }> = {};
  if (pageUserIds.length > 0) {
    const [ownedDealers, staffRows] = await Promise.all([
      db.select({ userId: dealersTable.userId, dealerId: dealersTable.id, dealerName: dealersTable.name })
        .from(dealersTable).where(inArray(dealersTable.userId, pageUserIds)),
      db.select({ userId: dealerStaffTable.userId, dealerId: dealerStaffTable.dealerId, role: dealerStaffTable.role, dealerName: dealersTable.name })
        .from(dealerStaffTable)
        .leftJoin(dealersTable, eq(dealerStaffTable.dealerId, dealersTable.id))
        .where(inArray(dealerStaffTable.userId, pageUserIds)),
    ]);
    for (const r of staffRows) proByUser[r.userId] = { dealerId: r.dealerId, dealerName: r.dealerName ?? "", role: String(r.role) };
    for (const r of ownedDealers) proByUser[r.userId] = { dealerId: r.dealerId, dealerName: r.dealerName, role: "owner" };
  }

  res.json({
    items: users.map(u => ({ ...u, listingCount: countByUser[u.id] ?? 0, proAccess: proByUser[u.id] ?? null })),
    total: Number(cnt),
    page,
    limit,
  });
});

// GET /admin/users/pending-review — MUST come before /:userId to avoid param clash
router.get("/admin/users/pending-review", requireAdmin, async (req, res): Promise<void> => {
  const reason = req.query.reason as string | undefined; // e.g. 'carte_grise_unreadable'

  const where = and(
    eq(usersTable.verificationPendingReview, true),
    reason ? ilike(usersTable.verificationReviewReason, `%${reason}%`) : undefined,
  );

  const users = await db
    .select()
    .from(usersTable)
    .where(where)
    .orderBy(desc(usersTable.createdAt))
    .limit(200);

  res.json({ items: users, total: users.length });
});

// PATCH /admin/users/:id
router.patch("/admin/users/:userId", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const userId = parseInt(raw, 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  const parsed = AdminUpdateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updates: Record<string, unknown> = {};
  if (parsed.data.role !== undefined) updates.role = parsed.data.role;
  if (parsed.data.isBanned !== undefined) updates.isBanned = parsed.data.isBanned;
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if ((parsed.data as any).forceVerify === true) updates.identityVerifiedAt = new Date();
  if ((parsed.data as any).sellerTier !== undefined) updates.sellerTier = (parsed.data as any).sellerTier;

  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, userId)).returning();
  if (!updated) { res.status(404).json({ error: "User not found" }); return; }

  // When banning a user, deactivate all their live listings
  if (parsed.data.isBanned === true) {
    await db.update(listingsTable)
      .set({ status: "rejected" })
      .where(and(eq(listingsTable.userId, userId), eq(listingsTable.status, "live")));
  }

  // Notify user when their account is banned or unbanned
  if (parsed.data.isBanned !== undefined) {
    const isBanned = parsed.data.isBanned;
    createNotification({
      userId: userId,
      type: "listing_rejected",
      title: isBanned ? "🚫 Votre compte a été suspendu" : "✅ Votre compte est réactivé",
      body: isBanned
        ? "Votre compte AutoMoto a été suspendu par un administrateur. Contactez le support pour plus d'informations."
        : "Votre suspension a été levée. Vous pouvez à nouveau utiliser AutoMoto normalement.",
      url: "/account",
    }).catch(() => {});
  }

  res.json(updated);
});

// POST /admin/users/:userId/request-resubmit — send push asking user to re-upload their carte grise
router.post("/admin/users/:userId/request-resubmit", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const userId = parseInt(raw, 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  await createNotification({
    userId,
    type: "system",
    title: "Action requise — Vérification",
    body: "Votre photo de carte grise n'a pas pu être lue automatiquement. Veuillez soumettre une photo plus nette depuis vos paramètres.",
  });
  await sendPushToUser(userId, {
    title: "Action requise — Vérification",
    body: "Votre photo de carte grise est illisible. Veuillez en soumettre une plus nette depuis Paramètres.",
    data: { screen: "Account" },
  }).catch(() => {});

  res.json({ ok: true });
});

// POST /admin/users/:userId/clear-review — mark verification review as resolved
router.post("/admin/users/:userId/clear-review", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const userId = parseInt(raw, 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  const [result] = await db
    .update(usersTable)
    .set({ verificationPendingReview: false, verificationReviewReason: null })
    .where(eq(usersTable.id, userId))
    .returning();
  if (!result) { res.status(404).json({ error: "User not found" }); return; }

  res.json(result);
});

// GET /admin/dealers
router.get("/admin/dealers", requireAdmin, async (req, res): Promise<void> => {
  const status = (req.query.status as string) ?? "pending";
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;

  const statusFilter = status !== "all" ? eq(dealersTable.status, status as "pending" | "approved" | "rejected") : undefined;

  const [dealers, [{ cnt }]] = await Promise.all([
    db.select().from(dealersTable).where(statusFilter).orderBy(desc(dealersTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(dealersTable).where(statusFilter),
  ]);

  const items = await Promise.all(dealers.map(async d => {
    const [{ listingCount }] = await db.select({ listingCount: count() }).from(listingsTable).where(eq(listingsTable.dealerId, d.id));
    return { ...d, totalListings: Number(listingCount) };
  }));

  res.json({ items, total: Number(cnt), page, limit });
});

// PATCH /admin/dealers/:id/status
router.patch("/admin/dealers/:dealerId/status", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const parsed = AdminUpdateDealerStatusBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const setData: Record<string, unknown> = { status: parsed.data.status };
  if (typeof (parsed.data as any).isFeatured === 'boolean') {
    setData.isFeatured = (parsed.data as any).isFeatured;
  }

  const [updated] = await db.update(dealersTable)
    .set(setData as any)
    .where(eq(dealersTable.id, dealerId))
    .returning();

  if (!updated) { res.status(404).json({ error: "Dealer not found" }); return; }
  req.log.info({ dealerId, status: parsed.data.status, adminId: (req as AuthenticatedRequest).user.id }, "Dealer status updated");
  const [{ listingCount }] = await db.select({ listingCount: count() }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId));
  res.json({ ...updated, totalListings: Number(listingCount) });
});

// PATCH /admin/dealers/:id/plan  — update dealer plan tier
router.patch("/admin/dealers/:dealerId/plan", requireAdmin, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const plan = req.body?.plan;
  if (!['basic', 'premium', 'enterprise'].includes(plan)) {
    res.status(400).json({ error: "plan must be basic, premium, or enterprise" }); return;
  }
  const [updated] = await db.update(dealersTable).set({ plan }).where(eq(dealersTable.id, dealerId)).returning();
  if (!updated) { res.status(404).json({ error: "Dealer not found" }); return; }
  res.json({ id: updated.id, plan: updated.plan });
});

// PATCH /admin/dealers/:id/certification  — update dealer certification level
router.patch("/admin/dealers/:dealerId/certification", requireAdmin, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const certificationLevel = req.body?.certificationLevel;
  if (!['none', 'verified', 'premium', 'elite'].includes(certificationLevel)) {
    res.status(400).json({ error: "certificationLevel must be none, verified, premium, or elite" }); return;
  }
  const [updated] = await db.update(dealersTable).set({ certificationLevel } as any).where(eq(dealersTable.id, dealerId)).returning();
  if (!updated) { res.status(404).json({ error: "Dealer not found" }); return; }
  res.json({ id: (updated as any).id, certificationLevel: (updated as any).certificationLevel });
});

// PATCH /admin/dealers/:id/modules — enable/disable feature modules (hasLocation, etc.)
router.patch("/admin/dealers/:dealerId/modules", requireAdmin, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const { hasLocation } = req.body ?? {};
  const patch: Record<string, boolean> = {};
  if (typeof hasLocation === 'boolean') patch.hasLocation = hasLocation;
  if (Object.keys(patch).length === 0) { res.status(400).json({ error: "No valid module fields provided" }); return; }
  const [updated] = await db.update(dealersTable).set(patch as any).where(eq(dealersTable.id, dealerId)).returning();
  if (!updated) { res.status(404).json({ error: "Dealer not found" }); return; }
  res.json({ id: updated.id, hasLocation: (updated as any).hasLocation });
});

// POST /admin/users/:userId/pro-access — grant Pro access (create dealership or attach to existing)
router.post("/admin/users/:userId/pro-access", requireAdmin, async (req, res): Promise<void> => {
  const userId = parseInt(String(req.params.userId), 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }
  const parsed = AdminGrantProAccessBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  // Already pro? (owns a dealership or is a staff member)
  const [ownedDealer] = await db.select({ id: dealersTable.id }).from(dealersTable).where(eq(dealersTable.userId, userId)).limit(1);
  const [staffRow] = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable).where(eq(dealerStaffTable.userId, userId)).limit(1);
  if (ownedDealer || staffRow) {
    res.status(409).json({ error: "Cet utilisateur a déjà un accès professionnel" }); return;
  }

  if (parsed.data.mode === "create") {
    const dealerName = parsed.data.dealerName?.trim();
    if (!dealerName) { res.status(400).json({ error: "dealerName is required when mode is create" }); return; }
    const slug = await generateUniqueSlug(dealerName);
    const [dealer] = await db.insert(dealersTable).values({ userId, name: dealerName, slug, status: "approved" } as any).returning();
    await db.insert(dealerStaffTable).values({ dealerId: dealer.id, userId, role: "owner" as any }).catch(() => {});
    try {
      await createNotification({ userId, type: "system", title: "Accès professionnel activé", body: `Votre espace concessionnaire "${dealer.name}" a été créé par un administrateur.` });
    } catch { /* non-critical */ }
    res.json({ success: true, dealerId: dealer.id, message: "Espace concessionnaire créé" });
    return;
  }

  // mode === "attach"
  const dealerId = parsed.data.dealerId;
  if (!dealerId) { res.status(400).json({ error: "dealerId is required when mode is attach" }); return; }
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const role = parsed.data.role ?? "seller";
  await db.insert(dealerStaffTable).values({ dealerId, userId, role: role as any });
  try {
    await createNotification({ userId, type: "system", title: "Accès professionnel activé", body: `Vous avez été ajouté à l'équipe de "${dealer.name}" (${role === "manager" ? "manager" : "vendeur"}).` });
  } catch { /* non-critical */ }
  res.json({ success: true, dealerId, message: "Utilisateur rattaché à la concession" });
});

// DELETE /admin/users/:userId/pro-access — revoke Pro access (detach from dealership)
router.delete("/admin/users/:userId/pro-access", requireAdmin, async (req, res): Promise<void> => {
  const userId = parseInt(String(req.params.userId), 10);
  if (isNaN(userId)) { res.status(400).json({ error: "Invalid userId" }); return; }

  const [ownedDealer] = await db.select({ id: dealersTable.id }).from(dealersTable).where(eq(dealersTable.userId, userId)).limit(1);
  if (ownedDealer) {
    res.status(400).json({ error: "Cet utilisateur est le propriétaire principal de sa concession. Transférez la propriété ou supprimez la concession avant de révoquer son accès." });
    return;
  }

  const staffRows = await db.select().from(dealerStaffTable).where(eq(dealerStaffTable.userId, userId));
  if (staffRows.length === 0) { res.status(404).json({ error: "Cet utilisateur n'a pas d'accès professionnel" }); return; }

  // Last-owner guard: don't orphan a dealership
  for (const row of staffRows) {
    if ((row as any).role === "owner") {
      const owners = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable)
        .where(and(eq(dealerStaffTable.dealerId, row.dealerId), eq(dealerStaffTable.role, "owner" as any)));
      if (owners.length <= 1) {
        res.status(400).json({ error: "Cet utilisateur est le dernier propriétaire de sa concession. Désignez un autre propriétaire avant de révoquer son accès." });
        return;
      }
    }
  }

  await db.delete(dealerStaffTable).where(eq(dealerStaffTable.userId, userId));
  try {
    await createNotification({ userId, type: "system", title: "Accès professionnel révoqué", body: "Votre accès à l'espace professionnel a été retiré par un administrateur." });
  } catch { /* non-critical */ }
  res.json({ success: true, message: "Accès professionnel révoqué" });
});

// GET /admin/stats
router.get("/admin/stats", requireAdmin, async (req, res): Promise<void> => {
  const [totalUsers, totalListings, pendingListings, liveListings, rejectedListings,
         totalDealers, pendingDealers, approvedDealers, revenueAll, revenueMonth, newUsers, byType] = await Promise.all([
    db.select({ cnt: count() }).from(usersTable),
    db.select({ cnt: count() }).from(listingsTable),
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "pending")),
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "live")),
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.status, "rejected")),
    db.select({ cnt: count() }).from(dealersTable),
    db.select({ cnt: count() }).from(dealersTable).where(eq(dealersTable.status, "pending")),
    db.select({ cnt: count() }).from(dealersTable).where(eq(dealersTable.status, "approved")),
    db.select({ total: sum(paymentsTable.amount) }).from(paymentsTable).where(eq(paymentsTable.status, "completed")),
    db.select({ total: sum(paymentsTable.amount) }).from(paymentsTable).where(and(eq(paymentsTable.status, "completed"), gte(paymentsTable.createdAt, new Date(new Date().getFullYear(), new Date().getMonth(), 1)))),
    db.select({ cnt: count() }).from(usersTable).where(gte(usersTable.createdAt, new Date(Date.now() - 7 * 86_400_000))),
    db.select({ type: listingsTable.vehicleType, count: count() }).from(listingsTable).where(eq(listingsTable.status, "live")).groupBy(listingsTable.vehicleType),
  ]);

  res.json({
    totalUsers: Number(totalUsers[0].cnt),
    totalListings: Number(totalListings[0].cnt),
    pendingListings: Number(pendingListings[0].cnt),
    liveListings: Number(liveListings[0].cnt),
    rejectedListings: Number(rejectedListings[0].cnt),
    totalDealers: Number(totalDealers[0].cnt),
    pendingDealers: Number(pendingDealers[0].cnt),
    approvedDealers: Number(approvedDealers[0].cnt),
    totalRevenue: Number(revenueAll[0].total ?? 0),
    revenueThisMonth: Number(revenueMonth[0].total ?? 0),
    newUsersThisWeek: Number(newUsers[0].cnt),
    listingsByType: byType.map(r => ({ type: r.type, count: Number(r.count) })),
  });
});

// GET /admin/analytics — time-series data for charts (last 30 days)
router.get("/admin/analytics", requireAdmin, async (req, res): Promise<void> => {
  const [dailyListings, dailyUsers, dailyRevenue] = await Promise.all([
    db.execute(sql`
      SELECT DATE(created_at) AS date, COUNT(*)::int AS count
      FROM listings
      WHERE created_at > NOW() - INTERVAL '30 days'
      GROUP BY DATE(created_at)
      ORDER BY date
    `),
    db.execute(sql`
      SELECT DATE(created_at) AS date, COUNT(*)::int AS count
      FROM users
      WHERE created_at > NOW() - INTERVAL '30 days'
      GROUP BY DATE(created_at)
      ORDER BY date
    `),
    db.execute(sql`
      SELECT DATE(created_at) AS date, SUM(amount)::float AS amount
      FROM payments
      WHERE status = 'completed' AND created_at > NOW() - INTERVAL '30 days'
      GROUP BY DATE(created_at)
      ORDER BY date
    `),
  ]);

  res.json({
    dailyListings: (dailyListings.rows as { date: string; count: number }[]).map(r => ({
      date: String(r.date),
      count: Number(r.count),
    })),
    dailyUsers: (dailyUsers.rows as { date: string; count: number }[]).map(r => ({
      date: String(r.date),
      count: Number(r.count),
    })),
    dailyRevenue: (dailyRevenue.rows as { date: string; amount: number }[]).map(r => ({
      date: String(r.date),
      amount: Number(r.amount ?? 0),
    })),
  });
});

// GET /admin/seller-stats — top 20 sellers by activity
router.get("/admin/seller-stats", requireAdmin, async (req, res): Promise<void> => {
  const result = await db.execute(sql`
    SELECT
      u.id,
      u.name,
      u.phone,
      u.seller_tier,
      COUNT(DISTINCT l.id) FILTER (WHERE l.status = 'live')::int  AS active_listings,
      COUNT(DISTINCT l.id) FILTER (WHERE l.status = 'sold')::int  AS sold_count,
      COALESCE(SUM(l.views), 0)::int                              AS total_views,
      MAX(l.created_at)                                           AS last_listing_at
    FROM users u
    JOIN listings l ON l.user_id = u.id
    WHERE u.role = 'user'
    GROUP BY u.id, u.name, u.phone, u.seller_tier
    ORDER BY active_listings DESC
    LIMIT 20
  `);
  res.json(result.rows);
});

// POST /admin/listing-fees/renewal-discount — save discount % + optional expiry + push all sellers with live listings
router.post("/admin/listing-fees/renewal-discount", requireAdmin, async (req, res): Promise<void> => {
  const percent = Number(req.body?.percent);
  if (isNaN(percent) || percent < 0 || percent > 100) {
    res.status(400).json({ error: "percent must be 0–100" }); return;
  }
  const rounded = Math.round(percent);

  // Optional campaign expiry — ISO 8601 datetime string
  const expiresAtRaw = req.body?.expiresAt;
  const expiresAt = expiresAtRaw ? new Date(expiresAtRaw) : null;
  if (expiresAtRaw && isNaN(expiresAt!.getTime())) {
    res.status(400).json({ error: "expiresAt must be a valid ISO 8601 datetime" }); return;
  }

  // Persist discount percent
  await db.insert(siteSettingsTable)
    .values({ key: "renewal_discount_percent", value: String(rounded), updatedAt: new Date() })
    .onConflictDoUpdate({ target: siteSettingsTable.key, set: { value: String(rounded), updatedAt: new Date() } });

  // Persist (or clear) the expiry
  await db.insert(siteSettingsTable)
    .values({ key: "renewal_discount_expires_at", value: expiresAt ? expiresAt.toISOString() : "", updatedAt: new Date() })
    .onConflictDoUpdate({ target: siteSettingsTable.key, set: { value: expiresAt ? expiresAt.toISOString() : "", updatedAt: new Date() } });

  let notified = 0;
  if (rounded > 0) {
    // Find unique sellers who have live listings
    const rows = await db
      .selectDistinct({ userId: listingsTable.userId })
      .from(listingsTable)
      .where(eq(listingsTable.status, "live"));

    const pushPayload = {
      title: `🏷️ Offre spéciale — ${rounded}% de remise`,
      body: `Prolongez votre annonce maintenant et économisez ${rounded}% sur les frais de renouvellement.`,
      url: "/account",
    };
    await Promise.allSettled(
      rows.map(({ userId }) =>
        Promise.allSettled([
          sendPushToUser(userId, pushPayload),
          sendWebPushToUser(userId, pushPayload),
        ])
      )
    );
    notified = rows.length;
  }

  res.json({ percent: rounded, notified, expiresAt: expiresAt ? expiresAt.toISOString() : null });
});

// GET /admin/listing-fees — admin view (same data, behind auth)
router.get("/admin/listing-fees", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(fees);
});

// POST /admin/listing-fees/promo/start — save originals → set all fees to 0
router.post("/admin/listing-fees/promo/start", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  // Only save originals for rows that aren't already in a promo
  await Promise.all(fees.map(f =>
    db.update(listingFeesTable)
      .set({
        standardPriceXof: f.standardPriceXof ?? f.priceXof, // keep existing backup if already set
        priceXof: 0,
      })
      .where(eq(listingFeesTable.durationDays, f.durationDays))
  ));
  const updated = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(updated);
});

// POST /admin/listing-fees/promo/end — restore original prices
router.post("/admin/listing-fees/promo/end", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  await Promise.all(fees.map(f =>
    db.update(listingFeesTable)
      .set({
        priceXof: f.standardPriceXof ?? f.priceXof,
        standardPriceXof: null,
      })
      .where(eq(listingFeesTable.durationDays, f.durationDays))
  ));
  const updated = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(updated);
});

// PUT /admin/listing-fees
router.put("/admin/listing-fees", requireAdmin, async (req, res): Promise<void> => {
  const fees = req.body?.fees;
  if (!Array.isArray(fees)) { res.status(400).json({ error: "fees must be an array" }); return; }

  for (const fee of fees) {
    const days = Number(fee.durationDays);
    const price = Number(fee.priceXof);
    if (!VALID_DURATIONS.includes(days as any) || isNaN(price) || price < 0) {
      res.status(400).json({ error: `Invalid fee entry: ${JSON.stringify(fee)}` }); return;
    }
    await db.update(listingFeesTable)
      .set({ priceXof: price })
      .where(eq(listingFeesTable.durationDays, days));
  }

  const updated = await db.select().from(listingFeesTable).orderBy(listingFeesTable.durationDays);
  res.json(updated);
});

// GET /admin/reports
router.get("/admin/reports", requireAdmin, async (req, res): Promise<void> => {
  const status = String(req.query.status ?? "pending");
  const page  = Math.max(1, parseInt(String(req.query.page  ?? "1"),  10));
  const limit = Math.min(100, parseInt(String(req.query.limit ?? "30"), 10));
  const offset = (page - 1) * limit;

  const reporter = alias(usersTable, "reporter");
  const reported = alias(usersTable, "reported");

  const where = status !== "all" ? eq(reportsTable.status, status as any) : undefined;

  const [rows, [{ cnt }]] = await Promise.all([
    db.select({
      id:             reportsTable.id,
      reason:         reportsTable.reason,
      status:         reportsTable.status,
      conversationId: reportsTable.conversationId,
      createdAt:      reportsTable.createdAt,
      reporterId:     reportsTable.reporterId,
      reportedId:     reportsTable.reportedId,
      reporterName:   reporter.name,
      reporterPhone:  reporter.phone,
      reportedName:   reported.name,
      reportedPhone:  reported.phone,
      reportedBanned: reported.isBanned,
    })
    .from(reportsTable)
    .leftJoin(reporter, eq(reportsTable.reporterId, reporter.id))
    .leftJoin(reported, eq(reportsTable.reportedId, reported.id))
    .where(where)
    .orderBy(desc(reportsTable.createdAt))
    .limit(limit).offset(offset),
    db.select({ cnt: count() }).from(reportsTable).where(where),
  ]);

  res.json({ items: rows, total: Number(cnt), page, limit });
});

// PATCH /admin/reports/:id/status
router.patch("/admin/reports/:id/status", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const status = String(req.body?.status ?? "");
  if (!["pending", "reviewed", "dismissed"].includes(status)) {
    res.status(400).json({ error: "status must be pending | reviewed | dismissed" }); return;
  }
  const [updated] = await db.update(reportsTable).set({ status: status as any }).where(eq(reportsTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Report not found" }); return; }

  // Notify the reporter when the report is resolved or dismissed
  if ((status === "reviewed" || status === "dismissed") && updated.reporterId) {
    createNotification({
      userId: updated.reporterId,
      type:   status === "reviewed" ? "listing_approved" : "listing_rejected",
      title:  status === "reviewed" ? "✅ Signalement traité" : "Signalement classé sans suite",
      body:   status === "reviewed"
        ? "Merci pour votre signalement. Notre équipe a pris les mesures appropriées."
        : "Après examen, votre signalement a été classé sans suite.",
      url:    "/notifications",
    }).catch(() => {});
  }

  res.json(updated);
});

// GET /admin/payments — list all payment transactions
router.get("/admin/payments", requireAdmin, async (req, res): Promise<void> => {
  const page   = Math.max(1, parseInt(String(req.query.page  ?? "1"), 10));
  const limit  = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"), 10)));
  const offset = (page - 1) * limit;
  const status = (req.query.status as string) ?? "all";
  const type   = (req.query.type   as string) ?? "all";
  const q      = (req.query.q      as string | undefined)?.trim();

  // When searching by user name/phone, first resolve matching userIds
  let userIdFilter: number[] | undefined;
  if (q) {
    const matchedUsers = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(or(ilike(usersTable.phone, `%${q}%`), ilike(usersTable.name, `%${q}%`)));
    userIdFilter = matchedUsers.map(u => u.id);
    if (userIdFilter.length === 0) {
      res.json({ items: [], total: 0, page, limit });
      return;
    }
  }

  const conditions: any[] = [];
  if (status !== "all") conditions.push(eq(paymentsTable.status, status as any));
  if (type   !== "all") conditions.push(eq(paymentsTable.type,   type   as any));
  if (userIdFilter)     conditions.push(
    userIdFilter.length === 1
      ? eq(paymentsTable.userId, userIdFilter[0])
      : inArray(paymentsTable.userId, userIdFilter)
  );
  const buildWhere = () =>
    conditions.length === 0 ? undefined :
    conditions.length === 1 ? conditions[0] :
    and(...(conditions as [any, any, ...any[]]));

  const [rows, [{ cnt }]] = await Promise.all([
    db.select({ payment: paymentsTable, user: usersTable, listing: listingsTable })
      .from(paymentsTable)
      .leftJoin(usersTable,    eq(paymentsTable.userId,    usersTable.id))
      .leftJoin(listingsTable, eq(paymentsTable.listingId, listingsTable.id))
      .where(buildWhere())
      .orderBy(desc(paymentsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ cnt: count() }).from(paymentsTable).where(buildWhere()),
  ]);

  res.json({
    items: rows.map(r => ({
      ...r.payment,
      user:    r.user    ? { id: r.user.id, phone: r.user.phone, name: r.user.name } : null,
      listing: r.listing ? { id: r.listing.id, title: r.listing.title }             : null,
    })),
    total: Number(cnt),
    page,
    limit,
  });
});

// GET /admin/boosts — list boost payment requests
router.get("/admin/boosts", requireAdmin, async (req, res): Promise<void> => {
  const status = (req.query.status as string) ?? "pending";
  const statusFilter = status !== "all" ? eq(paymentsTable.status, status as any) : undefined;

  const rows = await db
    .select({ payment: paymentsTable, user: usersTable, listing: listingsTable })
    .from(paymentsTable)
    .leftJoin(usersTable, eq(paymentsTable.userId, usersTable.id))
    .leftJoin(listingsTable, eq(paymentsTable.listingId, listingsTable.id))
    .where(
      statusFilter
        ? (statusFilter as any)
        : undefined
    )
    .orderBy(desc(paymentsTable.createdAt));

  // Only return premium-type payments
  const boosts = rows
    .filter(r => r.payment.type === "sponsored_banner" || r.payment.type === "top_category")
    .map(r => ({
      id:            r.payment.id,
      listingId:     r.payment.listingId,
      listingTitle:  r.listing?.title ?? '(annonce supprimée)',
      sellerName:    r.user?.name ?? null,
      sellerPhone:   r.user?.phone ?? '',
      featureType:   r.payment.type,
      amount:        r.payment.amount,
      paymentMethod: r.payment.provider ?? null,
      reference:     r.payment.reference ?? null,
      status:        r.payment.status,
      durationDays:  parseInt(r.payment.externalRef ?? '7', 10),
      createdAt:     r.payment.createdAt,
    }));

  res.json({ items: boosts });
});

// POST /admin/boosts/:id/approve — activate the boost on the listing
router.post("/admin/boosts/:id/approve", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [payment] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, id)).limit(1);
  if (!payment) { res.status(404).json({ error: "Boost not found" }); return; }
  if (payment.status !== "pending") { res.status(400).json({ error: "Only pending boosts can be approved" }); return; }

  // Two creation paths store durationDays differently:
  //   /payments/premium           → externalRef = String(durationDays) (authoritative, e.g. "7"),
  //                                 reference   = client-provided text (arbitrary, not a duration)
  //   /payments/mobile-money/initiate → reference = String(durationDays) (server-authoritative),
  //                                     externalRef = provider token (overwritten post-initiation)
  // Use exact string comparison (not parseInt) to avoid provider tokens like "7f4a..." being parsed
  // as 7. Check externalRef first (authoritative for the premium path); fall back to reference when
  // externalRef is not an exact duration string (mobile-money path, externalRef = provider token).
  const BOOST_VALID_DURATION_STRINGS = ["7", "15", "30", "60", "90"] as const;
  type ValidDuration = typeof BOOST_VALID_DURATION_STRINGS[number];
  const extRef = payment.externalRef ?? '';
  const ref    = payment.reference   ?? '';
  const durStr: ValidDuration | undefined =
    BOOST_VALID_DURATION_STRINGS.includes(extRef as ValidDuration) ? extRef as ValidDuration
    : BOOST_VALID_DURATION_STRINGS.includes(ref as ValidDuration)  ? ref  as ValidDuration
    : undefined;
  const durationDays = durStr ? parseInt(durStr, 10) : 7;
  const featuredUntil = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

  if (payment.listingId) {
    await db.update(listingsTable)
      .set({
        ...(payment.type === "sponsored_banner" ? { isFeatured: true, featuredUntil } : {}),
        ...(payment.type === "top_category"     ? { isTopCategory: true, featuredUntil } : {}),
      })
      .where(eq(listingsTable.id, payment.listingId));
  }

  const [updated] = await db.update(paymentsTable)
    .set({ status: "completed" })
    .where(eq(paymentsTable.id, id))
    .returning();

  const [user]    = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId)).limit(1);
  const [listing] = payment.listingId
    ? await db.select().from(listingsTable).where(eq(listingsTable.id, payment.listingId)).limit(1)
    : [null];

  const boostLabelApprove = updated.type === "sponsored_banner" ? "À la une" : "Top catégorie";
  const listingTitleApprove = listing?.title ?? "(annonce supprimée)";

  // In-app notification to seller on boost approval
  createNotification({
    userId: updated.userId,
    type: "boost_activated",
    title: "🚀 Votre boost est actif !",
    body: `Votre boost [${boostLabelApprove}] pour « ${listingTitleApprove} » est actif pour ${durationDays} jours. Votre annonce est maintenant mise en avant.`,
    url: payment.listingId ? `/listings/${payment.listingId}` : `/account`,
  }).catch(() => {});

  // SMS notification — graceful degrade (logs to console when Twilio not configured)
  if (user?.phone) {
    const smsBody = `Votre boost [${boostLabelApprove}] pour '${listingTitleApprove}' est maintenant actif pour ${durationDays} jours.`;
    sendSms(user.phone, smsBody).catch((e) =>
      req.log.warn({ e, userId: user.id }, "boost approval SMS failed"),
    );
  }

  res.json({
    id: updated.id, listingId: updated.listingId,
    listingTitle:  listing?.title ?? '(annonce supprimée)',
    sellerName:    user?.name ?? null, sellerPhone: user?.phone ?? '',
    featureType:   updated.type, amount: updated.amount,
    paymentMethod: updated.provider ?? null, reference: updated.reference ?? null,
    status:        updated.status,
    durationDays:  parseInt(updated.externalRef ?? '7', 10),
    createdAt:     updated.createdAt,
  });
});

// POST /admin/boosts/:id/reject — reject the boost request
router.post("/admin/boosts/:id/reject", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [payment] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, id)).limit(1);
  if (!payment) { res.status(404).json({ error: "Boost not found" }); return; }
  if (payment.status !== "pending") { res.status(400).json({ error: "Only pending boosts can be rejected" }); return; }

  const [updated] = await db.update(paymentsTable)
    .set({ status: "failed" })
    .where(eq(paymentsTable.id, id))
    .returning();

  const [user]    = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId)).limit(1);
  const [listing] = payment.listingId
    ? await db.select().from(listingsTable).where(eq(listingsTable.id, payment.listingId)).limit(1)
    : [null];

  const listingTitleReject = listing?.title ?? "(annonce supprimée)";

  // In-app notification to seller on boost rejection
  createNotification({
    userId: updated.userId,
    type: "boost_activated",
    title: "❌ Demande de boost refusée",
    body: `Votre demande de boost pour « ${listingTitleReject} » n'a pas pu être validée. Contactez notre équipe pour plus d'informations.`,
    url: `/account`,
  }).catch(() => {});

  // SMS notification — graceful degrade (logs to console when Twilio not configured)
  if (user?.phone) {
    const smsBody = `Votre demande de boost pour '${listingTitleReject}' n'a pas pu être validée. Contactez-nous pour plus d'infos.`;
    sendSms(user.phone, smsBody).catch((e) =>
      req.log.warn({ e, userId: user.id }, "boost rejection SMS failed"),
    );
  }

  res.json({
    id: updated.id, listingId: updated.listingId,
    listingTitle:  listing?.title ?? '(annonce supprimée)',
    sellerName:    user?.name ?? null, sellerPhone: user?.phone ?? '',
    featureType:   updated.type, amount: updated.amount,
    paymentMethod: updated.provider ?? null, reference: updated.reference ?? null,
    status:        updated.status,
    durationDays:  parseInt(updated.externalRef ?? '7', 10),
    createdAt:     updated.createdAt,
  });
});

// POST /admin/payments/:paymentId/refund — refund a completed payment
router.post("/admin/payments/:paymentId/refund", requireAdmin, async (req, res): Promise<void> => {
  const paymentId = parseInt(String(req.params.paymentId), 10);
  if (isNaN(paymentId)) { res.status(400).json({ error: "Invalid paymentId" }); return; }

  const [payment] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, paymentId)).limit(1);
  if (!payment) { res.status(404).json({ error: "Payment not found" }); return; }
  if (payment.status !== "completed") {
    res.status(400).json({ error: "Only completed payments can be refunded" }); return;
  }

  const now = new Date();

  // Update payment to refunded
  const [updated] = await db.update(paymentsTable)
    .set({ status: "refunded", refundedAt: now, updatedAt: now })
    .where(eq(paymentsTable.id, paymentId))
    .returning();

  // If it was a boost payment, deactivate the boost on the listing
  if (payment.listingId && (
    payment.type === "sponsored_banner" ||
    payment.type === "top_category" ||
    payment.type === "both_boosts"
  )) {
    await db.update(listingsTable)
      .set({
        ...(payment.type === "sponsored_banner" || payment.type === "both_boosts" ? { isFeatured: false, featuredUntil: null } : {}),
        ...(payment.type === "top_category"     || payment.type === "both_boosts" ? { isTopCategory: false } : {}),
      })
      .where(eq(listingsTable.id, payment.listingId));
  }

  // If it was a listing_fee payment, optionally deactivate (expire) the listing
  if (payment.listingId && payment.type === "listing_fee") {
    await db.update(listingsTable)
      .set({ status: "expired" })
      .where(and(eq(listingsTable.id, payment.listingId), eq(listingsTable.status, "live")));
  }

  // Notify the user
  await createNotification({
    userId: payment.userId,
    type: "boost_activated",
    title: "Remboursement effectué",
    body: "Votre remboursement a été effectué",
    url: "/payments",
  });

  const [user]    = await db.select().from(usersTable).where(eq(usersTable.id, payment.userId)).limit(1);
  const [listing] = payment.listingId
    ? await db.select().from(listingsTable).where(eq(listingsTable.id, payment.listingId)).limit(1)
    : [null];

  res.json({
    ...updated,
    user:    user    ? { id: user.id, phone: user.phone, name: user.name } : null,
    listing: listing ? { id: listing.id, title: listing.title }            : null,
  });
});

// ── SITE SETTINGS ─────────────────────────────────────────────────────────────

// GET /inspection-slots?date=YYYY-MM-DD  (public — returns available time slots for a date)
router.get("/inspection-slots", async (req, res): Promise<void> => {
  const { date } = req.query;
  if (!date || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "date required (YYYY-MM-DD)" }); return;
  }
  // Block Sundays
  const dow = new Date(date + 'T12:00:00').getDay();
  if (dow === 0) { res.json({ date, slots: [] }); return; }

  const ALL_SLOTS = ['08:00', '10:00', '12:00', '14:00', '16:00'];

  const booked = await db.select({ timeSlot: inspectionBookingsTable.timeSlot })
    .from(inspectionBookingsTable).where(eq(inspectionBookingsTable.date, date));
  const bookedSet = new Set(booked.map(b => b.timeSlot));

  const [blockedRow] = await db.select().from(siteSettingsTable)
    .where(eq(siteSettingsTable.key, 'inspection_blocked_slots')).limit(1);
  let adminBlocked: string[] = [];
  if (blockedRow?.value) {
    try {
      const parsed = JSON.parse(blockedRow.value) as { date: string; time: string }[];
      adminBlocked = parsed.filter(s => s.date === date).map(s => s.time);
    } catch { /* ignore */ }
  }

  res.json({
    date,
    slots: ALL_SLOTS.map(time => ({ time, available: !bookedSet.has(time) && !adminBlocked.includes(time) })),
  });
});

// GET /settings/:key  (public — no auth required)
router.get("/settings/:key", async (req, res): Promise<void> => {
  const { key } = req.params;
  const [row] = await db.select().from(siteSettingsTable).where(eq(siteSettingsTable.key, key)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ key: row.key, value: row.value, updatedAt: row.updatedAt });
});

// POST /admin/settings/upload-url  (admin only — get presigned upload URL)
router.post("/admin/settings/upload-url", requireAdmin, async (req, res): Promise<void> => {
  const { name, size, contentType } = req.body ?? {};
  if (!name || !size || !contentType) { res.status(400).json({ error: "name, size, contentType required" }); return; }
  try {
    const storage = new ObjectStorageService();
    const uploadURL = await storage.getObjectEntityUploadURLForSubPath(`settings/hero/${Date.now()}`);
    const objectPath = storage.normalizeObjectEntityPath(uploadURL.split('?')[0]);
    res.json({ uploadURL, objectPath, metadata: { name, size, contentType } });
  } catch (err) {
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

// GET /admin/dealer-reviews  (admin only — list all reviews across dealers)
router.get("/admin/dealer-reviews", requireAdmin, async (req, res): Promise<void> => {
  const page  = Math.max(1, parseInt(String(req.query.page  ?? "1"), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;
  const search = req.query.search ? String(req.query.search) : undefined;

  const dealerAlias  = alias(dealersTable, 'dr_dealer');
  const reviewerAlias = alias(usersTable, 'dr_reviewer');

  const whereClause = search
    ? or(
        ilike(reviewerAlias.name, `%${search}%`),
        ilike(dealerAlias.name, `%${search}%`),
      )
    : undefined;

  const [reviews, [{ total }]] = await Promise.all([
    db
      .select({
        id: dealerReviewsTable.id,
        dealerId: dealerReviewsTable.dealerId,
        dealerName: dealerAlias.name,
        userId: dealerReviewsTable.userId,
        userName: reviewerAlias.name,
        rating: dealerReviewsTable.rating,
        comment: dealerReviewsTable.comment,
        createdAt: dealerReviewsTable.createdAt,
      })
      .from(dealerReviewsTable)
      .innerJoin(dealerAlias, eq(dealerReviewsTable.dealerId, dealerAlias.id))
      .innerJoin(reviewerAlias, eq(dealerReviewsTable.userId, reviewerAlias.id))
      .where(whereClause)
      .orderBy(desc(dealerReviewsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(dealerReviewsTable)
      .innerJoin(dealerAlias, eq(dealerReviewsTable.dealerId, dealerAlias.id))
      .innerJoin(reviewerAlias, eq(dealerReviewsTable.userId, reviewerAlias.id))
      .where(whereClause),
  ]);

  res.json({ items: reviews, total: Number(total), page, limit });
});

// DELETE /admin/dealer-reviews/:reviewId  (admin only)
router.delete("/admin/dealer-reviews/:reviewId", requireAdmin, async (req, res): Promise<void> => {
  const reviewId = parseInt(String(req.params.reviewId), 10);
  if (isNaN(reviewId)) { res.status(400).json({ error: "Invalid reviewId" }); return; }
  await db.delete(dealerReviewsTable).where(eq(dealerReviewsTable.id, reviewId));
  res.json({ success: true });
});

// PUT /admin/settings/:key  (admin only — save setting value)
router.put("/admin/settings/:key", requireAdmin, async (req, res): Promise<void> => {
  const key = String(req.params.key);
  const value = String((req.body ?? {}).value ?? '');
  if (!value) { res.status(400).json({ error: "value required" }); return; }
  const [row] = await db.insert(siteSettingsTable)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: siteSettingsTable.key, set: { value, updatedAt: new Date() } })
    .returning();
  res.json({ key: row.key, value: row.value, updatedAt: row.updatedAt });
});

// POST /admin/dev/trigger-availability-check
// Dev/admin-only: immediately run one availability-check cycle without waiting
// for the 1-hour scheduler.  Useful for verifying the notification pipeline on
// real devices without having to manipulate timestamps in the database.
router.post("/admin/dev/trigger-availability-check", requireAdmin, async (req, res): Promise<void> => {
  try {
    await runAvailabilityCheck();
    res.json({ ok: true, message: "Availability check cycle completed" });
  } catch (err) {
    req.log.error({ err }, "Manual availability check failed");
    res.status(500).json({ error: "Availability check failed" });
  }
});

// GET /admin/listing-reports — returns recent listing reports with listing title and reporter name
router.get("/admin/listing-reports", requireAdmin, async (req, res): Promise<void> => {
  const reporter = alias(usersTable, "reporter");
  const rows = await db
    .select({
      id:          listingReportsTable.id,
      listingId:   listingReportsTable.listingId,
      reason:      listingReportsTable.reason,
      details:     listingReportsTable.details,
      createdAt:   listingReportsTable.createdAt,
      listingTitle: listingsTable.title,
      reporterName: reporter.name,
    })
    .from(listingReportsTable)
    .leftJoin(listingsTable, eq(listingReportsTable.listingId, listingsTable.id))
    .leftJoin(reporter, eq(listingReportsTable.reporterId, reporter.id))
    .orderBy(desc(listingReportsTable.createdAt))
    .limit(100);
  res.json(rows);
});

// DELETE /admin/listing-reports/:id — dismiss/delete a specific report
router.delete("/admin/listing-reports/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.delete(listingReportsTable).where(eq(listingReportsTable.id, id));
  res.json({ ok: true });
});

// GET /admin/announcement — public, returns the currently active non-expired announcement (or null)
router.get("/admin/announcement", async (_req, res): Promise<void> => {
  const now = new Date();
  const rows = await db
    .select()
    .from(siteAnnouncementsTable)
    .where(
      and(
        eq(siteAnnouncementsTable.isActive, true),
        or(
          isNull(siteAnnouncementsTable.expiresAt),
          sql`${siteAnnouncementsTable.expiresAt} > ${now}`,
        ),
      ),
    )
    .orderBy(desc(siteAnnouncementsTable.createdAt))
    .limit(1);

  res.json(rows[0] ?? null);
});

// POST /admin/announcement — create/update announcement (admin only)
router.post("/admin/announcement", requireAdmin, async (req, res): Promise<void> => {
  const { message, type, expiresAt: expiresAtRaw } = req.body ?? {};
  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: "message is required" }); return;
  }
  const validTypes = ['info', 'warning', 'success'];
  const announcementType = validTypes.includes(type) ? type : 'info';
  const expiresAt = expiresAtRaw ? new Date(expiresAtRaw) : null;
  if (expiresAtRaw && isNaN(expiresAt!.getTime())) {
    res.status(400).json({ error: "expiresAt must be a valid ISO datetime" }); return;
  }

  // Deactivate any existing active announcements first
  await db.update(siteAnnouncementsTable)
    .set({ isActive: false })
    .where(eq(siteAnnouncementsTable.isActive, true));

  const [created] = await db.insert(siteAnnouncementsTable)
    .values({
      message: message.trim().slice(0, 200),
      type: announcementType,
      isActive: true,
      ...(expiresAt ? { expiresAt } : {}),
    })
    .returning();

  res.json(created);
});

// GET /admin/disputes — list all disputes with reporter/reported names, listing title
router.get("/admin/disputes", requireAdmin, async (req, res): Promise<void> => {
  const reporter = alias(usersTable, "reporter");
  const reported = alias(usersTable, "reported");
  const rows = await db
    .select({
      id:           disputesTable.id,
      reason:       disputesTable.reason,
      details:      disputesTable.details,
      status:       disputesTable.status,
      adminNote:    disputesTable.adminNote,
      createdAt:    disputesTable.createdAt,
      resolvedAt:   disputesTable.resolvedAt,
      listingId:    disputesTable.listingId,
      conversationId: disputesTable.conversationId,
      reporterName: reporter.name,
      reportedName: reported.name,
      listingTitle: listingsTable.title,
    })
    .from(disputesTable)
    .leftJoin(reporter, eq(disputesTable.reporterId, reporter.id))
    .leftJoin(reported, eq(disputesTable.reportedId, reported.id))
    .leftJoin(listingsTable, eq(disputesTable.listingId, listingsTable.id))
    .orderBy(desc(disputesTable.createdAt))
    .limit(200);
  res.json(rows);
});

// PATCH /admin/disputes/:id — resolve or dismiss a dispute
router.patch("/admin/disputes/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const { status, adminNote } = req.body ?? {};
  const validStatuses = ["open", "resolved", "dismissed"];
  if (status && !validStatuses.includes(status)) {
    res.status(400).json({ error: `status must be one of: ${validStatuses.join(", ")}` }); return;
  }
  const updateData: Record<string, unknown> = {};
  if (status) {
    updateData.status = status;
    if (status === "resolved" || status === "dismissed") {
      updateData.resolvedAt = new Date();
    }
  }
  if (adminNote !== undefined) {
    updateData.adminNote = String(adminNote).trim() || null;
  }
  if (Object.keys(updateData).length === 0) {
    res.status(400).json({ error: "No fields to update" }); return;
  }
  const [updated] = await db
    .update(disputesTable)
    .set(updateData as any)
    .where(eq(disputesTable.id, id))
    .returning();
  if (!updated) { res.status(404).json({ error: "Dispute not found" }); return; }
  res.json(updated);
});

// DELETE /admin/announcement/:id — deactivate an announcement (admin only)
router.delete("/admin/announcement/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [updated] = await db.update(siteAnnouncementsTable)
    .set({ isActive: false })
    .where(eq(siteAnnouncementsTable.id, id))
    .returning();

  if (!updated) { res.status(404).json({ error: "Announcement not found" }); return; }
  res.json({ ok: true });
});

// GET /admin/inspection-requests — list all buyer inspection requests
router.get("/admin/inspection-requests", requireAdmin, async (req, res): Promise<void> => {
  const requesterAlias = alias(usersTable, "requester");

  const rows = await db
    .select({
      id:            listingInspectionRequestsTable.id,
      listingId:     listingInspectionRequestsTable.listingId,
      listingTitle:  listingsTable.title,
      requesterId:   listingInspectionRequestsTable.requesterId,
      requesterPhone: requesterAlias.phone,
      message:       listingInspectionRequestsTable.message,
      status:        listingInspectionRequestsTable.status,
      createdAt:     listingInspectionRequestsTable.createdAt,
    })
    .from(listingInspectionRequestsTable)
    .leftJoin(listingsTable, eq(listingInspectionRequestsTable.listingId, listingsTable.id))
    .leftJoin(requesterAlias, eq(listingInspectionRequestsTable.requesterId, requesterAlias.id))
    .orderBy(desc(listingInspectionRequestsTable.createdAt));

  res.json(rows);
});

// PATCH /admin/inspection-requests/:id/accept — accept an inspection request
// Body (optional): { date: "YYYY-MM-DD", timeSlot: "HH:MM" }
router.patch("/admin/inspection-requests/:id/accept", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { date, timeSlot } = req.body ?? {};

  // Fetch the request to get listingId + requesterId
  const [request] = await db
    .select()
    .from(listingInspectionRequestsTable)
    .where(eq(listingInspectionRequestsTable.id, id))
    .limit(1);

  if (!request) { res.status(404).json({ error: "Request not found" }); return; }
  if (request.status === "accepted") { res.status(409).json({ error: "Already accepted" }); return; }

  // Mark request accepted
  const [updated] = await db
    .update(listingInspectionRequestsTable)
    .set({ status: "accepted" })
    .where(eq(listingInspectionRequestsTable.id, id))
    .returning();

  // Create a booking in inspection_bookings so technicians can see it
  const [booking] = await db
    .insert(inspectionBookingsTable)
    .values({
      listingId:           request.listingId,
      requesterId:         request.requesterId,
      inspectionRequestId: id,
      date:                date ?? null,
      timeSlot:            timeSlot ?? null,
      status:              "pending",
    })
    .returning();

  // Notify requester that their inspection request was accepted
  if (request.requesterId) {
    Promise.allSettled([
      createNotification({
        userId: request.requesterId,
        type:   "listing_approved" as const,
        title:  "✅ Inspection acceptée",
        body:   "Votre demande de contrôle mécanique a été acceptée. Notre technicien vous contactera sous peu.",
        url:    "/account",
      }),
      sendPushToUser(request.requesterId, {
        title: "✅ Inspection acceptée",
        body:  "Votre demande de contrôle mécanique a été acceptée.",
        url:   "/account",
      }),
    ]).catch(() => {});
  }

  res.json({ ok: true, request: updated, booking });
});

// POST /admin/broadcast — send a push notification to all users
router.post("/admin/broadcast", requireAdmin, async (req, res): Promise<void> => {
  const { title, body, url } = req.body ?? {};
  if (!title || !body) { res.status(400).json({ error: "title and body required" }); return; }

  const allUsers = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.isBanned, false));
  let sent = 0;
  for (const u of allUsers) {
    try {
      await createNotification({
        userId: u.id,
        type: "system",
        title: String(title),
        body: String(body),
        url: url ? String(url) : undefined,
      });
      sent++;
    } catch { /* skip individual failures */ }
  }

  res.json({ ok: true, sent });
});

// ── Vehicle Makes & Models ──────────────────────────────────────────────────

// GET /admin/makes
router.get("/admin/makes", requireAdmin, async (_req, res): Promise<void> => {
  const makes = await db
    .select()
    .from(vehicleMakesTable)
    .orderBy(vehicleMakesTable.name);
  res.json(makes);
});

// POST /admin/makes
router.post("/admin/makes", requireAdmin, async (req, res): Promise<void> => {
  const { name, logoUrl } = req.body as { name?: string; logoUrl?: string };
  if (!name?.trim()) {
    res.status(400).json({ error: "name is required" });
    return;
  }
  const [make] = await db
    .insert(vehicleMakesTable)
    .values({ name: name.trim(), logoUrl: logoUrl ?? null })
    .returning();
  res.status(201).json(make);
});

// DELETE /admin/makes/:id (soft delete)
router.delete("/admin/makes/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  await db.update(vehicleMakesTable).set({ isActive: false }).where(eq(vehicleMakesTable.id, id));
  res.json({ ok: true });
});

// GET /admin/makes/:makeId/models
router.get("/admin/makes/:makeId/models", requireAdmin, async (req, res): Promise<void> => {
  const makeId = parseInt(String(req.params.makeId), 10);
  if (isNaN(makeId)) { res.status(400).json({ error: "invalid makeId" }); return; }
  const models = await db
    .select()
    .from(vehicleModelsTable)
    .where(and(eq(vehicleModelsTable.makeId, makeId), eq(vehicleModelsTable.isActive, true)))
    .orderBy(vehicleModelsTable.name);
  res.json(models);
});

// POST /admin/makes/:makeId/models
router.post("/admin/makes/:makeId/models", requireAdmin, async (req, res): Promise<void> => {
  const makeId = parseInt(String(req.params.makeId), 10);
  if (isNaN(makeId)) { res.status(400).json({ error: "invalid makeId" }); return; }
  const { name } = req.body as { name?: string };
  if (!name?.trim()) { res.status(400).json({ error: "name is required" }); return; }
  const [model] = await db
    .insert(vehicleModelsTable)
    .values({ makeId, name: name.trim() })
    .returning();
  res.status(201).json(model);
});

// DELETE /admin/models/:id (soft delete)
router.delete("/admin/models/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  await db.update(vehicleModelsTable).set({ isActive: false }).where(eq(vehicleModelsTable.id, id));
  res.json({ ok: true });
});

// ── Discount Campaigns ────────────────────────────────────────────────────────

// GET /admin/campaigns — list all campaigns
router.get("/admin/campaigns", requireAdmin, async (_req, res): Promise<void> => {
  const campaigns = await db
    .select()
    .from(discountCampaignsTable)
    .orderBy(desc(discountCampaignsTable.createdAt));
  res.json(campaigns);
});

// POST /admin/campaigns — create campaign
router.post("/admin/campaigns", requireAdmin, async (req, res): Promise<void> => {
  const { code, discountPct, endsAt, type, startsAt } = req.body ?? {};

  if (!code?.trim()) {
    res.status(400).json({ error: "code est requis" });
    return;
  }
  if (discountPct == null || isNaN(Number(discountPct)) || Number(discountPct) < 1 || Number(discountPct) > 100) {
    res.status(400).json({ error: "discountPct doit être entre 1 et 100" });
    return;
  }
  if (!endsAt) {
    res.status(400).json({ error: "endsAt est requis" });
    return;
  }
  const endsAtDate = new Date(endsAt);
  if (isNaN(endsAtDate.getTime())) {
    res.status(400).json({ error: "endsAt invalide" });
    return;
  }

  try {
    const [campaign] = await db
      .insert(discountCampaignsTable)
      .values({
        code:        code.trim().toUpperCase(),
        type:        type ?? "renewal",
        discountPct: Number(discountPct),
        endsAt:      endsAtDate,
        startsAt:    startsAt ? new Date(startsAt) : new Date(),
        isActive:    true,
      })
      .returning();
    res.status(201).json(campaign);
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Un campaign avec ce code existe déjà" });
      return;
    }
    throw err;
  }
});

// PATCH /admin/campaigns/:id — update isActive or endsAt
router.patch("/admin/campaigns/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "id invalide" }); return; }

  const updates: Record<string, unknown> = {};
  if (req.body.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);
  if (req.body.endsAt !== undefined) {
    const d = new Date(req.body.endsAt);
    if (isNaN(d.getTime())) { res.status(400).json({ error: "endsAt invalide" }); return; }
    updates.endsAt = d;
  }
  if (req.body.discountPct !== undefined) {
    const pct = Number(req.body.discountPct);
    if (isNaN(pct) || pct < 1 || pct > 100) { res.status(400).json({ error: "discountPct invalide" }); return; }
    updates.discountPct = pct;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "Aucun champ à mettre à jour" });
    return;
  }

  const [updated] = await db
    .update(discountCampaignsTable)
    .set(updates as any)
    .where(eq(discountCampaignsTable.id, id))
    .returning();

  if (!updated) { res.status(404).json({ error: "Campaign introuvable" }); return; }
  res.json(updated);
});

// DELETE /admin/campaigns/:id — delete
router.delete("/admin/campaigns/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "id invalide" }); return; }

  await db.delete(discountCampaignsTable).where(eq(discountCampaignsTable.id, id));
  res.json({ ok: true });
});

export default router;
