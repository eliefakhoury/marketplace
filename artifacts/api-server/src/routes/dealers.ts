import { markListingSold } from "../services/listing.service";
import { Router, type IRouter, type Response } from "express";
import { scryptSync, randomBytes, timingSafeEqual, createHash } from "crypto";
import rateLimit from "express-rate-limit";
import { ipKeyGenerator } from "express-rate-limit";
import { eq, and, or, ne, desc, asc, count, avg, sum, inArray, isNotNull, isNull, sql, countDistinct, gte, gt, lt, lte } from "drizzle-orm";
import { db, dealersTable, listingsTable, auctionsTable, dealerStaffTable, usersTable, dealerReviewsTable, dealerCustomPagesTable, dealerPostsTable, conversationsTable, savedListingsTable, messagesTable, dealerFollowersTable, paymentsTable, dealerLeadsTable, blocksTable, dealerTasksTable, bookingsTable, dealerBlockedSlotsTable, otpSessionsTable, dealerExpensesTable, dealerFinanceAuditTable, dealerInvoicesTable, dealerStockTable, dealerDocTemplatesTable, dealerSaleDocumentsTable, dealerManualSalesTable, dealerStockFeePaymentsTable, saleSignatureRequestsTable, siteSettingsTable } from "@workspace/db";
import { CreateDealerBody, UpdateDealerBody, AddDealerStaffBody } from "@workspace/api-zod";
import { requireAuth, requireAdmin, AuthenticatedRequest } from "../middlewares/auth";
import { generateOtp, sendWhatsAppOtp, twilioConfigured } from "../lib/twilio";
import { createNotification } from "../lib/notifications";
import { sendPushToUser } from "../lib/pushNotifications";
import { parseNotifPrefs } from "../lib/notificationPrefs";
import * as XLSX from "xlsx";
import { VIN_REGEX, decodeViaGlobalVin, decodeViaNhtsa, buildVinResponse } from "../services/vin.service";
import { env } from "../config/env";

// Rate limit: max 3 leads per IP per hour
const leadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => `lead:ip:${ipKeyGenerator(req.ip ?? "")}`,
  handler: (_req, res) => {
    res.status(429).json({ error: "Vous avez soumis trop de demandes. Réessayez dans une heure." });
  },
});

// Rate limit: max 3 reviews per user per day (per dealer is 1 due to upsert, but across all dealers)
const reviewRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => {
    const user = (req as AuthenticatedRequest).user;
    return user ? `review:user:${user.id}` : ipKeyGenerator(req.ip ?? "");
  },
  handler: (_req, res) => {
    res.status(429).json({ error: "Vous avez soumis trop d'avis aujourd'hui. Réessayez demain." });
  },
});

const router: IRouter = Router();

async function getDealerRating(dealerId: number): Promise<{ avgRating: number | null; reviewCount: number }> {
  const [row] = await db
    .select({ avgRating: avg(dealerReviewsTable.rating), reviewCount: count() })
    .from(dealerReviewsTable)
    .where(eq(dealerReviewsTable.dealerId, dealerId));
  return {
    avgRating: row?.avgRating != null ? Math.round(Number(row.avgRating) * 10) / 10 : null,
    reviewCount: Number(row?.reviewCount ?? 0),
  };
}

function formatDealer(dealer: typeof dealersTable.$inferSelect, totalListings?: number, rating?: { avgRating: number | null; reviewCount: number }) {
  return { ...dealer, totalListings: totalListings ?? 0, ...(rating ?? {}) };
}

async function getDealerListingCount(dealerId: number): Promise<number> {
  const [{ cnt }] = await db.select({ cnt: count() }).from(listingsTable)
    .where(eq(listingsTable.dealerId, dealerId));
  return Number(cnt);
}

async function formatDealerFull(dealer: typeof dealersTable.$inferSelect) {
  const [total, rating] = await Promise.all([
    getDealerListingCount(dealer.id),
    getDealerRating(dealer.id),
  ]);
  return formatDealer(dealer, total, rating);
}

// ── Slug helpers ─────────────────────────────────────────────────────────────

function slugify(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")  // strip accents
    .replace(/[^a-z0-9]+/g, "-")      // non-alnum → dash
    .replace(/^-+|-+$/g, "");          // trim leading/trailing dashes
}

/**
 * Resolve a user's role on a dealership: 'owner' (primary owner or staff owner row),
 * 'manager', 'seller', or null when the user has no link to this dealer.
 * Admins are handled by callers separately (user.role === 'admin').
 */
async function getDealerAccess(userId: number, dealer: { id: number; userId: number; status?: string | null }): Promise<{ role: 'owner' | 'manager' | 'seller'; permissions: string[] | null } | null> {
  // Pro access requires an approved dealership — pending/rejected dealers have no pro space yet.
  let status = dealer.status;
  if (status === undefined) {
    const [row] = await db.select({ status: dealersTable.status }).from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
    status = row?.status ?? null;
  }
  if (status !== "approved") return null;
  if (dealer.userId === userId) return { role: 'owner', permissions: null };
  const [row] = await db.select({ role: dealerStaffTable.role, permissions: dealerStaffTable.permissions })
    .from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealer.id), eq(dealerStaffTable.userId, userId)))
    .limit(1);
  if (!row) return null;
  let permissions: string[] | null = null;
  try { permissions = row.permissions ? JSON.parse(row.permissions) : null; } catch { permissions = null; }
  return { role: row.role as 'owner' | 'manager' | 'seller', permissions };
}

async function getDealerRole(userId: number, dealer: { id: number; userId: number; status?: string | null }): Promise<'owner' | 'manager' | 'seller' | null> {
  return (await getDealerAccess(userId, dealer))?.role ?? null;
}

/**
 * True when the user may act on the given dashboard section(s) of this dealer.
 * Owners and managers have full access; sellers are limited to their stored
 * permissions list (null = all sections, mirroring the dashboard nav gating).
 */
export async function hasDealerSection(userId: number, dealer: { id: number; userId: number; status?: string | null }, sections: string[]): Promise<boolean> {
  const access = await getDealerAccess(userId, dealer);
  if (!access) return false;
  if (access.role === 'owner' || access.role === 'manager') return true;
  if (access.permissions === null) return true;
  return sections.some(sec => access.permissions!.includes(sec));
}

/** Resolve the dealership a user works for: owned first, else first staff membership. */
async function resolveMyDealer(userId: number) {
  const [owned] = await db.select().from(dealersTable).where(eq(dealersTable.userId, userId)).limit(1);
  if (owned) return owned;
  const [staffRow] = await db.select({ dealerId: dealerStaffTable.dealerId }).from(dealerStaffTable).where(eq(dealerStaffTable.userId, userId)).limit(1);
  if (!staffRow) return null;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, staffRow.dealerId)).limit(1);
  return dealer ?? null;
}

export async function generateUniqueSlug(name: string, city?: string | null, excludeId?: number): Promise<string> {
  const base = slugify([name, city].filter(Boolean).join("-")) || `dealer-${Date.now()}`;
  let candidate = base;
  let n = 2;
  for (;;) {
    const where = excludeId
      ? and(eq(dealersTable.slug, candidate), ne(dealersTable.id, excludeId))
      : eq(dealersTable.slug, candidate);
    const [existing] = await db.select({ id: dealersTable.id }).from(dealersTable).where(where).limit(1);
    if (!existing) return candidate;
    candidate = `${base}-${n++}`;
  }
}

// GET /guides — aggregate recent guides across all approved dealers (public, no-cache)
router.get("/guides", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const limit = Math.min(12, Math.max(1, parseInt(String(req.query.limit ?? "6"), 10)));
    const guides = await db
      .select({
        id: dealerPostsTable.id,
        title: dealerPostsTable.title,
        intro: dealerPostsTable.intro,
        coverImage: dealerPostsTable.coverImage,
        createdAt: dealerPostsTable.originalCreatedAt,
        dealerId: dealerPostsTable.dealerId,
        dealerName: dealersTable.name,
        dealerSlug: dealersTable.slug,
      })
      .from(dealerPostsTable)
      .innerJoin(dealersTable, eq(dealerPostsTable.dealerId, dealersTable.id))
      .where(and(eq(dealerPostsTable.kind, 'guide'), eq(dealersTable.status, 'approved')))
      .orderBy(desc(dealerPostsTable.originalCreatedAt), desc(dealerPostsTable.createdAt))
      .limit(limit);
    res.json(guides);
  } catch (err) {
    console.error("[GET /guides] Unexpected error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Helper to format a post row for API responses
function formatPost(post: typeof dealerPostsTable.$inferSelect) {
  return {
    id: post.id,
    kind: post.kind,
    title: post.title,
    coverImage: post.coverImage,
    intro: post.intro,
    body: post.body,
    sections: post.sectionsJson ? (() => { try { return JSON.parse(post.sectionsJson!); } catch { return []; } })() : [],
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    sortOrder: post.sortOrder,
    originalCreatedAt: post.originalCreatedAt,
    createdAt: post.createdAt,
  };
}

// GET /dealers/:dealerId/posts — public, no auth
router.get("/dealers/:dealerId/posts", async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const kind = String(req.query.kind ?? "blog");
  if (kind !== "blog" && kind !== "guide") { res.status(400).json({ error: "kind must be 'blog' or 'guide'" }); return; }

  try {
    let posts = await db
      .select()
      .from(dealerPostsTable)
      .where(and(eq(dealerPostsTable.dealerId, dealerId), eq(dealerPostsTable.kind, kind)))
      .orderBy(asc(dealerPostsTable.sortOrder), desc(dealerPostsTable.createdAt));

    // Lazy migration: if no posts in table, seed from displayOptions JSON
    if (posts.length === 0) {
      const [dealer] = await db.select({ displayOptions: dealersTable.displayOptions })
        .from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
      if (dealer?.displayOptions) {
        try {
          const opts = JSON.parse(dealer.displayOptions);
          const jsonKey = kind === "blog" ? "blogPosts" : "guidePosts";
          const rawPosts: any[] = Array.isArray(opts[jsonKey]) ? opts[jsonKey] : [];
          if (rawPosts.length > 0) {
            const toInsert = rawPosts
              .filter((p: any) => p?.id && p?.title)
              .map((p: any, i: number) => ({
                id: String(p.id),
                dealerId,
                kind,
                title: String(p.title),
                coverImage: p.coverImage ?? null,
                intro: p.intro ?? null,
                body: p.body ?? null,
                sectionsJson: p.sections ? JSON.stringify(p.sections) : null,
                seoTitle: p.seoTitle ?? null,
                seoDescription: p.seoDescription ?? null,
                sortOrder: i,
                originalCreatedAt: p.createdAt ? new Date(p.createdAt) : null,
              }));
            if (toInsert.length > 0) {
              await db.insert(dealerPostsTable).values(toInsert).onConflictDoNothing();
              posts = await db
                .select()
                .from(dealerPostsTable)
                .where(and(eq(dealerPostsTable.dealerId, dealerId), eq(dealerPostsTable.kind, kind)))
                .orderBy(asc(dealerPostsTable.sortOrder), desc(dealerPostsTable.createdAt));
            }
          }
        } catch { /* non-fatal — skip malformed displayOptions */ }
      }
    }

    res.json(posts.map(formatPost));
  } catch (err) {
    console.error("[GET /dealers/:dealerId/posts] Unexpected error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// POST /dealers/:dealerId/posts — auth required, dealer must own it
router.post("/dealers/:dealerId/posts", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  try {
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["content"]))) { res.status(403).json({ error: "Forbidden" }); return; }

    const { kind, title, coverImage, intro, body, sections, seoTitle, seoDescription } = req.body;
    if (!kind || (kind !== "blog" && kind !== "guide")) { res.status(400).json({ error: "kind must be 'blog' or 'guide'" }); return; }
    if (!title) { res.status(400).json({ error: "title is required" }); return; }

    const id = crypto.randomUUID();
    const [created] = await db.insert(dealerPostsTable).values({
      id,
      dealerId,
      kind: String(kind),
      title: String(title),
      coverImage: coverImage ? String(coverImage) : null,
      intro: intro ? String(intro) : null,
      body: body ? String(body) : null,
      sectionsJson: sections ? JSON.stringify(sections) : null,
      seoTitle: seoTitle ? String(seoTitle) : null,
      seoDescription: seoDescription ? String(seoDescription) : null,
      sortOrder: 0,
      originalCreatedAt: new Date(),
    }).returning();

    // Clean up displayOptions: strip old JSON posts for this kind to avoid duplication
    if (dealer.displayOptions) {
      try {
        const opts = JSON.parse(dealer.displayOptions);
        const jsonKey = kind === "blog" ? "blogPosts" : "guidePosts";
        if (opts[jsonKey]) {
          delete opts[jsonKey];
          await db.update(dealersTable)
            .set({ displayOptions: JSON.stringify(opts) })
            .where(eq(dealersTable.id, dealerId));
        }
      } catch { /* non-fatal */ }
    }

    res.status(201).json(formatPost(created));
  } catch (err) {
    console.error("[POST /dealers/:dealerId/posts] Unexpected error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// PATCH /dealers/:dealerId/posts/reorder — auth required (MUST be before /:postId)
router.patch("/dealers/:dealerId/posts/reorder", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  try {
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["content"]))) { res.status(403).json({ error: "Forbidden" }); return; }

    const { kind, order } = req.body;
    if (!Array.isArray(order)) { res.status(400).json({ error: "order must be an array of post IDs" }); return; }

    // Update sortOrder for each post in a transaction
    await db.transaction(async (tx) => {
      for (let i = 0; i < order.length; i++) {
        await tx.update(dealerPostsTable)
          .set({ sortOrder: i })
          .where(and(
            eq(dealerPostsTable.id, String(order[i])),
            eq(dealerPostsTable.dealerId, dealerId),
            kind ? eq(dealerPostsTable.kind, String(kind)) : undefined,
          ));
      }
    });

    res.json({ success: true });
  } catch (err) {
    console.error("[PATCH /dealers/:dealerId/posts/reorder] Unexpected error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// PATCH /dealers/:dealerId/posts/:postId — auth required, dealer must own it
router.patch("/dealers/:dealerId/posts/:postId", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const postId = String(req.params.postId);

  try {
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["content"]))) { res.status(403).json({ error: "Forbidden" }); return; }

    const [existing] = await db.select().from(dealerPostsTable)
      .where(and(eq(dealerPostsTable.id, postId), eq(dealerPostsTable.dealerId, dealerId))).limit(1);
    if (!existing) { res.status(404).json({ error: "Post not found" }); return; }

    const set: Partial<typeof dealerPostsTable.$inferInsert> = {};
    if (req.body.title !== undefined) set.title = String(req.body.title);
    if (req.body.coverImage !== undefined) set.coverImage = req.body.coverImage ? String(req.body.coverImage) : null;
    if (req.body.intro !== undefined) set.intro = req.body.intro ? String(req.body.intro) : null;
    if (req.body.body !== undefined) set.body = req.body.body ? String(req.body.body) : null;
    if (req.body.sections !== undefined) set.sectionsJson = req.body.sections ? JSON.stringify(req.body.sections) : null;
    if (req.body.seoTitle !== undefined) set.seoTitle = req.body.seoTitle ? String(req.body.seoTitle) : null;
    if (req.body.seoDescription !== undefined) set.seoDescription = req.body.seoDescription ? String(req.body.seoDescription) : null;
    if (req.body.sortOrder !== undefined) set.sortOrder = Number(req.body.sortOrder);

    const [updated] = await db.update(dealerPostsTable)
      .set(set)
      .where(eq(dealerPostsTable.id, postId))
      .returning();

    res.json(formatPost(updated));
  } catch (err) {
    console.error("[PATCH /dealers/:dealerId/posts/:postId] Unexpected error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// DELETE /dealers/:dealerId/posts/:postId — auth required, dealer must own it
router.delete("/dealers/:dealerId/posts/:postId", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const postId = String(req.params.postId);

  try {
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["content"]))) { res.status(403).json({ error: "Forbidden" }); return; }

    const [existing] = await db.select().from(dealerPostsTable)
      .where(and(eq(dealerPostsTable.id, postId), eq(dealerPostsTable.dealerId, dealerId))).limit(1);
    if (!existing) { res.status(404).json({ error: "Post not found" }); return; }

    await db.delete(dealerPostsTable)
      .where(and(eq(dealerPostsTable.id, postId), eq(dealerPostsTable.dealerId, dealerId)));

    res.status(204).send();
  } catch (err) {
    console.error("[DELETE /dealers/:dealerId/posts/:postId] Unexpected error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// GET /dealers/featured — MUST come before /:id
router.get("/dealers/featured", async (req, res): Promise<void> => {
  // BEFORE: 1 dealer query + 1 getDealerListingCount() per dealer = 1+N queries.
  // AFTER:  1 dealer query + 1 GROUP BY count query = 2 total.
  const dealers = await db.select().from(dealersTable)
    .where(and(eq(dealersTable.status, "approved"), eq(dealersTable.isFeatured, true)))
    .orderBy(desc(dealersTable.createdAt)).limit(6);

  if (dealers.length === 0) { res.json([]); return; }

  const dealerIds = dealers.map(d => d.id);
  const countRows = await db
    .select({ dealerId: listingsTable.dealerId, cnt: count() })
    .from(listingsTable)
    .where(and(inArray(listingsTable.dealerId, dealerIds), eq(listingsTable.status, "live")))
    .groupBy(listingsTable.dealerId);

  const countMap = new Map(countRows.map(r => [r.dealerId, Number(r.cnt)]));
  res.json(dealers.map(d => formatDealer(d, countMap.get(d.id) ?? 0)));
});

// GET /dealers/my — MUST come before /:id
router.get("/dealers/my", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable)
    .where(eq(dealersTable.userId, user.id)).limit(1);

  if (dealer) {
    // User is the owner — full access.
    // Lazy migration: ensure an owner row exists in dealer_staff so staff lists are unified.
    const [existingOwnerRow] = await db.select({ id: dealerStaffTable.id })
      .from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealer.id), eq(dealerStaffTable.userId, user.id)))
      .limit(1);
    if (!existingOwnerRow) {
      await db.insert(dealerStaffTable).values({ dealerId: dealer.id, userId: user.id, role: 'owner' as any }).catch(() => {});
    }
    res.json({ ...(await formatDealerFull(dealer)), isOwner: true, staffRole: 'owner' });
    return;
  }

  // Check if user is a staff member on any dealership
  const [staffRow] = await db
    .select({ dealerId: dealerStaffTable.dealerId, role: dealerStaffTable.role, permissions: dealerStaffTable.permissions })
    .from(dealerStaffTable)
    .where(eq(dealerStaffTable.userId, user.id))
    .limit(1);

  if (!staffRow) { res.status(404).json({ error: "No dealership found for this account" }); return; }

  const [staffDealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, staffRow.dealerId)).limit(1);
  if (!staffDealer) { res.status(404).json({ error: "No dealership found for this account" }); return; }

  const staffPermissions: string[] | null = staffRow.permissions ? JSON.parse(staffRow.permissions) : null;
  res.json({ ...(await formatDealerFull(staffDealer)), isOwner: false, staffRole: staffRow.role, staffPermissions });
});

// GET /dealers
router.get("/dealers", async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;
  const location = req.query.location as string | undefined;

  const where = and(
    eq(dealersTable.status, "approved"),
    location ? eq(dealersTable.city, location) : undefined,
  );

  const [dealers, [{ cnt }]] = await Promise.all([
    db.select().from(dealersTable).where(where).orderBy(desc(dealersTable.isFeatured), desc(dealersTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(dealersTable).where(where),
  ]);

  // BEFORE: formatDealerFull() ran 2 queries per dealer (count + rating) = 2N queries.
  // AFTER:  2 GROUP BY queries cover the entire page at once.
  if (dealers.length === 0) { res.json({ items: [], total: Number(cnt), page, limit }); return; }

  const dealerIds = dealers.map(d => d.id);
  const [listingCounts, ratingRows] = await Promise.all([
    db.select({ dealerId: listingsTable.dealerId, cnt: count() })
      .from(listingsTable)
      .where(and(inArray(listingsTable.dealerId, dealerIds), eq(listingsTable.status, "live")))
      .groupBy(listingsTable.dealerId),
    db.select({ dealerId: dealerReviewsTable.dealerId, avgRating: avg(dealerReviewsTable.rating), cnt: count() })
      .from(dealerReviewsTable)
      .where(inArray(dealerReviewsTable.dealerId, dealerIds))
      .groupBy(dealerReviewsTable.dealerId),
  ]);

  const listingCountMap = new Map(listingCounts.map(r => [r.dealerId, Number(r.cnt)]));
  const ratingMap       = new Map(ratingRows.map(r => [r.dealerId, {
    avgRating:   r.avgRating != null ? Math.round(Number(r.avgRating) * 10) / 10 : null,
    reviewCount: Number(r.cnt),
  }]));

  const items = dealers.map(d => formatDealer(d, listingCountMap.get(d.id) ?? 0, ratingMap.get(d.id)));
  res.json({ items, total: Number(cnt), page, limit });
});

// POST /dealers
router.post("/dealers", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateDealerBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const user = (req as AuthenticatedRequest).user;

  const existing = await db.select().from(dealersTable).where(eq(dealersTable.userId, user.id)).limit(1);
  if (existing.length > 0) { res.status(409).json({ error: "You already have a dealership registered" }); return; }

  const slug = await generateUniqueSlug(parsed.data.name, (parsed.data as any).city);
  const [dealer] = await db.insert(dealersTable).values({ userId: user.id, ...parsed.data, slug }).returning();
  // Auto-insert owner row in dealer_staff so staff lists are unified from day one
  await db.insert(dealerStaffTable).values({ dealerId: dealer.id, userId: user.id, role: 'owner' as any }).catch(() => {});
  // Onboarding notification — fire-and-forget
  try {
    const { createNotification } = await import("../lib/notifications.js");
    await createNotification({ userId: user.id, type: "system", title: "Bienvenue sur AutoMoto Pro !", body: `Votre espace concessionnaire "${dealer.name}" a bien été créé. Commencez par ajouter vos annonces.` });
  } catch { /* non-critical */ }
  res.status(201).json(formatDealer(dealer, 0));
});

// GET /dealers/:id  — accepts either a numeric id or a human-readable slug
router.get("/dealers/:dealerId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const numId = parseInt(raw, 10);
  // Pure integer → lookup by id; anything else → lookup by slug
  const where = (!isNaN(numId) && String(numId) === raw)
    ? eq(dealersTable.id, numId)
    : eq(dealersTable.slug, raw);

  const [dealer] = await db.select().from(dealersTable).where(where).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }

  res.json(await formatDealerFull(dealer));
});

// POST /dealers/:id/view — increments storefront page-view counter (public)
router.post("/dealers/:dealerId/view", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const numId = parseInt(raw, 10);
  const where = (!isNaN(numId) && String(numId) === raw)
    ? eq(dealersTable.id, numId)
    : eq(dealersTable.slug, raw);
  await db.update(dealersTable)
    .set({ storefrontViews: sql`${dealersTable.storefrontViews} + 1` })
    .where(where);
  res.json({ ok: true });
});

// PATCH /dealers/:id
router.patch("/dealers/:dealerId", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const parsed = UpdateDealerBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  // Validate branches JSON structure when provided
  if (typeof parsed.data.branches === 'string') {
    let branchArr: unknown;
    try { branchArr = JSON.parse(parsed.data.branches); } catch {
      res.status(400).json({ error: 'branches must be valid JSON' }); return;
    }
    if (!Array.isArray(branchArr)) {
      res.status(400).json({ error: 'branches must be a JSON array' }); return;
    }
    for (const b of branchArr) {
      if (b === null || typeof b !== 'object') {
        res.status(400).json({ error: 'each branch must be an object' }); return;
      }
      if (typeof (b as Record<string, unknown>).name !== 'string' || !(b as Record<string, unknown>).name) {
        res.status(400).json({ error: 'each branch must have a non-empty name' }); return;
      }
      if (typeof (b as Record<string, unknown>).city !== 'string' || !(b as Record<string, unknown>).city) {
        res.status(400).json({ error: 'each branch must have a non-empty city' }); return;
      }
    }
  }

  // Guard: if no recognised fields were sent, nothing to update (Drizzle would throw "No values to set")
  const updateData = parsed.data as Record<string, unknown>;
  if (Object.values(updateData).every(v => v === undefined)) {
    const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
    res.json(await formatDealerFull(dealer));
    return;
  }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["profil","vitrine","logo","pages","content","domaine","seo"]))) { res.status(403).json({ error: "Forbidden" }); return; }

  // Strip undefined values so Drizzle never receives an empty set
  const cleanData = Object.fromEntries(Object.entries(updateData).filter(([, v]) => v !== undefined));
  const [updated] = await db.update(dealersTable).set(cleanData).where(eq(dealersTable.id, dealerId)).returning();
  res.json(await formatDealerFull(updated));
});

// GET /dealers/:id/reviews
router.get("/dealers/:dealerId/reviews", async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const page  = Math.max(1, parseInt(String(req.query.page  ?? "1"), 10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "10"), 10)));
  const offset = (page - 1) * limit;

  const sort = String(req.query.sort ?? "newest");
  const orderClause = sort === "highest" ? desc(dealerReviewsTable.rating)
    : sort === "lowest" ? dealerReviewsTable.rating
    : desc(dealerReviewsTable.createdAt);

  const [reviews, [{ cnt }], distribution] = await Promise.all([
    db
      .select({
        id: dealerReviewsTable.id,
        rating: dealerReviewsTable.rating,
        comment: dealerReviewsTable.comment,
        dealerReply: dealerReviewsTable.dealerReply,
        dealerRepliedAt: dealerReviewsTable.dealerRepliedAt,
        createdAt: dealerReviewsTable.createdAt,
        userId: dealerReviewsTable.userId,
        userName: usersTable.name,
      })
      .from(dealerReviewsTable)
      .innerJoin(usersTable, eq(dealerReviewsTable.userId, usersTable.id))
      .where(eq(dealerReviewsTable.dealerId, dealerId))
      .orderBy(orderClause)
      .limit(limit)
      .offset(offset),
    db.select({ cnt: count() }).from(dealerReviewsTable).where(eq(dealerReviewsTable.dealerId, dealerId)),
    db.select({ rating: dealerReviewsTable.rating, cnt: count() })
      .from(dealerReviewsTable)
      .where(eq(dealerReviewsTable.dealerId, dealerId))
      .groupBy(dealerReviewsTable.rating),
  ]);

  const ratingDist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of distribution) ratingDist[row.rating] = Number(row.cnt);

  const rating = await getDealerRating(dealerId);
  res.json({ items: reviews, total: Number(cnt), page, limit, ratingDist, ...rating });
});

// POST /dealers/:id/reviews (upsert — one review per user)
router.post("/dealers/:dealerId/reviews", requireAuth, reviewRateLimit, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const { rating, comment } = req.body;
  if (typeof rating !== "number" || rating < 1 || rating > 5) {
    res.status(400).json({ error: "rating must be an integer between 1 and 5" }); return;
  }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select({ id: dealersTable.id, userId: dealersTable.userId, status: dealersTable.status }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (dealer.userId === user.id) { res.status(403).json({ error: "Dealers cannot review themselves" }); return; }

  await db
    .insert(dealerReviewsTable)
    .values({ dealerId, userId: user.id, rating: Math.round(rating), comment: comment ?? null })
    .onConflictDoUpdate({
      target: [dealerReviewsTable.dealerId, dealerReviewsTable.userId],
      set: { rating: Math.round(rating), comment: comment ?? null },
    });

  // Notify the dealer owner that a new review was submitted
  createNotification({
    userId: dealer.userId,
    type:   "listing_approved",
    title:  `⭐ Nouvel avis client (${Math.round(rating)}/5)`,
    body:   comment
      ? `"${comment.slice(0, 80)}${comment.length > 80 ? '…' : ''}"`
      : `Un client vous a laissé une note de ${Math.round(rating)}/5.`,
    url:    `/dealers/${dealerId}#avis`,
  }).catch(() => {});

  const updated = await getDealerRating(dealerId);
  res.status(201).json(updated);
});

// POST /dealers/:dealerId/reviews/:reviewId/reply  (dealer owner only)
router.post("/dealers/:dealerId/reviews/:reviewId/reply", requireAuth, async (req, res): Promise<void> => {
  const dealerId  = parseInt(String(Array.isArray(req.params.dealerId)  ? req.params.dealerId[0]  : req.params.dealerId),  10);
  const reviewId  = parseInt(String(Array.isArray(req.params.reviewId)  ? req.params.reviewId[0]  : req.params.reviewId),  10);
  if (isNaN(dealerId) || isNaN(reviewId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select({ id: dealersTable.id, userId: dealersTable.userId, status: dealersTable.status }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const _role = user.role === "admin" ? "owner" : await getDealerRole(user.id, dealer);
  if (_role !== "owner" && _role !== "manager") { res.status(403).json({ error: "Forbidden" }); return; }

  const reply = typeof req.body.reply === "string" ? req.body.reply.trim() : null;

  const [updated] = await db
    .update(dealerReviewsTable)
    .set({ dealerReply: reply || null, dealerRepliedAt: reply ? new Date() : null })
    .where(and(eq(dealerReviewsTable.id, reviewId), eq(dealerReviewsTable.dealerId, dealerId)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Review not found" }); return; }

  // Notify the reviewer that the dealer has replied to their review
  if (reply && updated.userId) {
    const [dealerInfo] = await db.select({ name: dealersTable.name }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    createNotification({
      userId: updated.userId,
      type:   "listing_approved",
      title:  "💬 Le concessionnaire a répondu à votre avis",
      body:   `${dealerInfo?.name ?? "Le concessionnaire"} a répondu à votre évaluation.`,
      url:    `/dealers/${dealerId}#avis`,
    }).catch(() => {});
  }

  res.json({ id: updated.id, dealerReply: updated.dealerReply, dealerRepliedAt: updated.dealerRepliedAt });
});

// PATCH /dealers/:id/reviews/:reviewId  (admin only)
router.patch("/dealers/:dealerId/reviews/:reviewId", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const reviewId = parseInt(String(req.params.reviewId), 10);
  if (isNaN(dealerId) || isNaN(reviewId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { rating, comment } = req.body;
  if (rating !== undefined && (typeof rating !== "number" || rating < 1 || rating > 5)) {
    res.status(400).json({ error: "rating must be an integer between 1 and 5" }); return;
  }

  const [existing] = await db.select({ id: dealerReviewsTable.id }).from(dealerReviewsTable)
    .where(and(eq(dealerReviewsTable.id, reviewId), eq(dealerReviewsTable.dealerId, dealerId))).limit(1);
  if (!existing) { res.status(404).json({ error: "Review not found" }); return; }

  const updates: Record<string, unknown> = {};
  if (rating !== undefined) updates.rating = Math.round(rating);
  if (comment !== undefined) updates.comment = comment;

  await db.update(dealerReviewsTable).set(updates).where(eq(dealerReviewsTable.id, reviewId));
  const updated = await getDealerRating(dealerId);
  res.json(updated);
});

// DELETE /dealers/:id/reviews/:reviewId  (admin OR dealer owner OR review author)
router.delete("/dealers/:dealerId/reviews/:reviewId", requireAuth, async (req, res): Promise<void> => {
  const user    = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const reviewId = parseInt(String(req.params.reviewId), 10);
  if (isNaN(dealerId) || isNaN(reviewId)) { res.status(400).json({ error: "Invalid id" }); return; }

  // Load the review first to check authorship
  const [existing] = await db
    .select({ id: dealerReviewsTable.id, userId: dealerReviewsTable.userId })
    .from(dealerReviewsTable)
    .where(and(eq(dealerReviewsTable.id, reviewId), eq(dealerReviewsTable.dealerId, dealerId)))
    .limit(1);
  if (!existing) { res.status(404).json({ error: "Review not found" }); return; }

  // Check the dealer exists for owner check
  const [dealer] = await db.select({ userId: dealersTable.userId }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }

  const isAdmin       = user.role === 'admin';
  const isDealerOwner = dealer.userId === user.id;
  const isAuthor      = existing.userId === user.id;
  if (!isAdmin && !isDealerOwner && !isAuthor) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  await db.delete(dealerReviewsTable).where(eq(dealerReviewsTable.id, reviewId));
  const updated = await getDealerRating(dealerId);
  res.json(updated);
});

// GET /dealers/:id/listings
router.get("/dealers/:dealerId/listings", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10)));
  const offset = (page - 1) * limit;
  const rawStatus = String(req.query.status ?? "live");
  const VALID_STATUSES = ["live", "pending", "rejected", "sold", "expired", "all"] as const;
  const statusFilter = VALID_STATUSES.includes(rawStatus as any) ? rawStatus : "live";

  // Determine if request is from the dealer's owner/staff or an admin (allows viewing non-live)
  let isOwner = false;
  try {
    const u = (req as any).session?.user ?? (req as any).user;
    if (u) {
      if (u.role === 'admin') isOwner = true;
      else {
        const [dRow] = await db.select({ id: dealersTable.id, userId: dealersTable.userId, status: dealersTable.status }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
        if (dRow) isOwner = await hasDealerSection(u.id, dRow, ["annonces", "stats"]);
      }
    }
  } catch { /* treat as public */ }
  // Public pages only see live; authenticated owner/dashboard can filter by status
  const effectiveStatus = isOwner ? statusFilter : "live";
  const statusCond = effectiveStatus === "all"
    ? eq(listingsTable.dealerId, dealerId)
    : and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, effectiveStatus as any));

  const VALID_VEHICLE_TYPES = ["car", "van", "motorbike", "ev"] as const;
  const rawVehicleType = String(req.query.vehicleType ?? "");
  const vehicleTypeCond = VALID_VEHICLE_TYPES.includes(rawVehicleType as any)
    ? eq(listingsTable.vehicleType, rawVehicleType as typeof VALID_VEHICLE_TYPES[number])
    : undefined;
  const fullCond = vehicleTypeCond ? and(statusCond, vehicleTypeCond) : statusCond;

  const rawSort = String(req.query.sort ?? "newest");
  const orderBy = rawSort === "price_asc"   ? asc(listingsTable.price)
    : rawSort === "price_desc"  ? desc(listingsTable.price)
    : rawSort === "mileage_asc" ? asc(listingsTable.mileage)
    : rawSort === "views"       ? desc(listingsTable.views)
    : desc(listingsTable.createdAt);

  const [listings, [{ cnt }]] = await Promise.all([
    db.select().from(listingsTable).where(fullCond).orderBy(orderBy).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(fullCond),
  ]);

  res.json({ items: listings, total: Number(cnt), page, limit });
});

// GET /dealers/:id/stats
router.get("/dealers/:dealerId/stats", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  // Also need dealer's userId to scope conversations
  const [dealer] = await db.select({ userId: dealersTable.userId }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [all, live, pending, rejected, sold, views, conversations, saved, respondedConvs, recentConvs] = await Promise.all([
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId)),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "pending"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "rejected"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "sold"))),
    db.select({ total: sum(listingsTable.views) }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId)),
    dealer
      ? db.select({ cnt: count() }).from(conversationsTable).where(eq(conversationsTable.sellerId, dealer.userId))
      : Promise.resolve([{ cnt: 0 }]),
    // Count how many times any of this dealer's listings have been saved/favorited
    db.select({ cnt: count() })
      .from(savedListingsTable)
      .innerJoin(listingsTable, eq(savedListingsTable.listingId, listingsTable.id))
      .where(eq(listingsTable.dealerId, dealerId)),
    // Count distinct conversations where dealer has sent at least one reply
    dealer
      ? db.select({ cnt: countDistinct(conversationsTable.id) })
          .from(conversationsTable)
          .innerJoin(messagesTable, eq(messagesTable.conversationId, conversationsTable.id))
          .where(and(eq(conversationsTable.sellerId, dealer.userId), eq(messagesTable.senderId, dealer.userId)))
      : Promise.resolve([{ cnt: 0 }]),
    // Count new conversations in the last 7 days
    dealer
      ? db.select({ cnt: count() }).from(conversationsTable)
          .where(and(
            eq(conversationsTable.sellerId, dealer.userId),
            gte(conversationsTable.createdAt, sevenDaysAgo),
          ))
      : Promise.resolve([{ cnt: 0 }]),
  ]);

  const [dealerRow] = await db.select({ storefrontViews: dealersTable.storefrontViews }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  const totalConvs = Number((conversations as any)[0]?.cnt ?? 0);
  const responded = Number((respondedConvs as any)[0]?.cnt ?? 0);
  res.json({
    totalListings: Number(all[0].cnt),
    liveListings: Number(live[0].cnt),
    pendingListings: Number(pending[0].cnt),
    rejectedListings: Number(rejected[0].cnt),
    soldListings: Number(sold[0].cnt),
    totalViews: Number(views[0].total ?? 0),
    totalConversations: totalConvs,
    conversationsLast7Days: Number((recentConvs as any)[0]?.cnt ?? 0),
    totalSaved: Number(saved[0].cnt),
    storefrontViews: dealerRow?.storefrontViews ?? 0,
    responseRate: totalConvs > 0 ? Math.round((responded / totalConvs) * 100) : null,
  });
});

// GET /dealers/:id/staff — public (name+role only); full data for owner/admin
router.get("/dealers/:dealerId/staff", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }

  // Determine if the requester is the owner/staff or admin (optional Bearer auth)
  let isOwner = false;
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const { validateSession } = await import("../services/auth.service.js");
      const row = await validateSession(authHeader.slice(7));
      const sessionUser = row?.user;
      if (sessionUser && !sessionUser.isBanned) {
        isOwner = sessionUser.id === dealer.userId || sessionUser.role === 'admin'
          || !!(await getDealerRole(sessionUser.id, dealer));
      }
    }
  } catch {}

  const staffRows = await db
    .select({ id: dealerStaffTable.id, dealerId: dealerStaffTable.dealerId, userId: dealerStaffTable.userId, role: dealerStaffTable.role, permissions: dealerStaffTable.permissions, photoUrl: dealerStaffTable.photoUrl, branch: dealerStaffTable.branch, name: usersTable.name, phone: usersTable.phone, avatarUrl: usersTable.avatarUrl })
    .from(dealerStaffTable)
    .leftJoin(usersTable, eq(dealerStaffTable.userId, usersTable.id))
    .where(eq(dealerStaffTable.dealerId, dealerId));

  // Public view: name + role + avatarUrl + photoUrl only. Owner/admin: include phone + permissions.
  res.json(staffRows.map(r => ({
    id: r.id, dealerId: r.dealerId, userId: r.userId, role: r.role,
    photoUrl: r.photoUrl, branch: r.branch,
    permissions: isOwner ? (r.permissions ? JSON.parse(r.permissions) : null) : undefined,
    user: { id: r.userId, name: r.name, avatarUrl: r.avatarUrl, ...(isOwner ? { phone: r.phone } : {}) },
  })));
});

// ── Staff PIN helpers ─────────────────────────────────────────────────────────
function hashStaffPin(pin: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyStaffPin(pin: string, stored: string): boolean {
  try {
    const [salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const candidate = scryptSync(pin, salt, 32).toString('hex');
    return timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(hash, 'hex'));
  } catch { return false; }
}

// GET /dealers/:dealerId/staff/me — current user's own staff record
router.get("/dealers/:dealerId/staff/me", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const [row] = await db
    .select({ id: dealerStaffTable.id, role: dealerStaffTable.role, permissions: dealerStaffTable.permissions, branch: dealerStaffTable.branch, staffPin: dealerStaffTable.staffPin })
    .from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id)))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Not a staff member of this dealer" }); return; }
  res.json({ id: row.id, role: row.role, branch: row.branch, hasPin: !!row.staffPin });
});

// PUT /dealers/:dealerId/staff/me/pin — set or update the current staff member's PIN
router.put("/dealers/:dealerId/staff/me/pin", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!/^\d{4}$/.test(pin)) { res.status(400).json({ error: "Le code PIN doit être composé de 4 chiffres." }); return; }

  const [row] = await db
    .select({ id: dealerStaffTable.id })
    .from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id)))
    .limit(1);
  if (!row) { res.status(403).json({ error: "Forbidden" }); return; }

  await db.update(dealerStaffTable).set({ staffPin: hashStaffPin(pin) }).where(eq(dealerStaffTable.id, row.id));
  res.json({ ok: true });
});

// POST /dealers/:dealerId/staff/me/pin/verify — verify the current staff member's PIN
router.post("/dealers/:dealerId/staff/me/pin/verify", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!/^\d{4}$/.test(pin)) { res.status(400).json({ error: "Le code PIN doit être composé de 4 chiffres." }); return; }

  const [row] = await db
    .select({ staffPin: dealerStaffTable.staffPin })
    .from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id)))
    .limit(1);
  if (!row?.staffPin) { res.status(404).json({ error: "No PIN set" }); return; }

  if (!verifyStaffPin(pin, row.staffPin)) {
    res.status(403).json({ error: "Code PIN incorrect" });
    return;
  }
  res.json({ valid: true });
});

// Rate limit: max 3 PIN reset OTP requests per user per 15 minutes
const pinResetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => {
    const user = (req as AuthenticatedRequest).user;
    return user ? `pinreset:user:${user.id}` : ipKeyGenerator(req.ip ?? "");
  },
  handler: (_req, res) => {
    res.status(429).json({ error: "Trop de demandes. Réessayez dans 15 minutes." });
  },
});

// Rate limit: max 5 PIN reset verification attempts per user per 15 minutes
// (prevents brute-forcing the 6-digit code within its 10-minute lifetime).
const pinResetVerifyRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => {
    const user = (req as AuthenticatedRequest).user;
    return user ? `pinresetv:user:${user.id}` : ipKeyGenerator(req.ip ?? "");
  },
  handler: (_req, res) => {
    res.status(429).json({ error: "Trop de tentatives. Réessayez dans 15 minutes." });
  },
});

// Reset codes are stored under a purpose-scoped key so they can never be
// confused with (or invalidated by / substituted for) login OTPs, and are
// bound to the specific dealer they were requested for.
const pinResetOtpKey = (dealerId: number, phone: string) => `pinreset:${dealerId}:${phone.trim()}`;
const PIN_RESET_OTP_TTL_MS = 10 * 60 * 1000;

// POST /dealers/:dealerId/staff/me/pin/reset-request — send an OTP to the staff
// member's own phone so they can reset a forgotten portal PIN.
router.post("/dealers/:dealerId/staff/me/pin/reset-request", requireAuth, pinResetRateLimit, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const [row] = await db
    .select({ id: dealerStaffTable.id })
    .from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id)))
    .limit(1);
  if (!row) { res.status(404).json({ error: "Not a staff member" }); return; }
  if (!user.phone) { res.status(400).json({ error: "Aucun numéro de téléphone associé à votre compte." }); return; }

  const key = pinResetOtpKey(dealerId, user.phone);
  const otp = generateOtp();
  try {
    // Replace any previous reset code for this dealer+phone (login OTPs are
    // untouched — they live under the raw phone key).
    await db.delete(otpSessionsTable).where(eq(otpSessionsTable.phone, key));
    await db.insert(otpSessionsTable).values({ phone: key, otp, expiresAt: new Date(Date.now() + PIN_RESET_OTP_TTL_MS) });
    await sendWhatsAppOtp(user.phone, otp);
  } catch {
    res.status(500).json({ error: "Échec de l'envoi du code. Réessayez." });
    return;
  }
  res.json({ sent: true });
});

// POST /dealers/:dealerId/staff/me/pin/reset-verify — verify the OTP; on success
// the stored PIN is cleared so the setup screen lets the user choose a new one.
router.post("/dealers/:dealerId/staff/me/pin/reset-verify", requireAuth, pinResetVerifyRateLimit, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
  if (!/^\d{4,8}$/.test(otp)) { res.status(400).json({ error: "Code invalide." }); return; }

  const [row] = await db
    .select({ id: dealerStaffTable.id })
    .from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id)))
    .limit(1);
  if (!row) { res.status(404).json({ error: "Not a staff member" }); return; }
  if (!user.phone) { res.status(400).json({ error: "Aucun numéro de téléphone associé à votre compte." }); return; }

  // Dev master code mirrors the login flow when Twilio is not configured.
  const devBypass = !twilioConfigured && process.env.NODE_ENV !== "production" && otp === "000000";
  if (!devBypass) {
    // Atomic consume: delete-if-valid in a single statement so a code can
    // never be redeemed twice, even under concurrent requests.
    const consumed = await db
      .delete(otpSessionsTable)
      .where(and(
        eq(otpSessionsTable.phone, pinResetOtpKey(dealerId, user.phone)),
        eq(otpSessionsTable.otp, otp),
        gt(otpSessionsTable.expiresAt, new Date()),
      ))
      .returning({ id: otpSessionsTable.id });
    if (consumed.length === 0) { res.status(403).json({ error: "Code incorrect ou expiré." }); return; }
  }

  await db.update(dealerStaffTable).set({ staffPin: null } as any).where(eq(dealerStaffTable.id, row.id));
  res.json({ success: true });
});

/**
 * Normalize a phone number for lookup: returns candidate formats so a user
 * stored as "+22507809723397" is found when the owner types "07809723397",
 * "22507809723397" or "+225 07 80 97 23 397".
 */
function phoneCandidates(input: string): string[] {
  const raw = input.trim();
  const digits = raw.replace(/[^\d]/g, "");
  const out = new Set<string>([raw]);
  if (digits) {
    out.add(`+${digits}`);
    if (digits.startsWith("00")) out.add(`+${digits.slice(2)}`);
    if (digits.startsWith("225")) out.add(`+${digits}`);
    else out.add(`+225${digits}`);          // local format e.g. 07809723397
  }
  return [...out];
}

/** Validate that a branch id belongs to the dealer's branches JSON. Returns true when valid or empty. */
function isValidBranch(dealer: any, branch: unknown): boolean {
  if (branch === undefined || branch === null || branch === "") return true;
  if (branch === "__main__") return true; // sentinel: dealer's main location (head office)
  if (typeof branch !== "string" || branch.length > 100) return false;
  try {
    const raw = dealer.branches;
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(arr) && arr.some((b: any) => b && b.id === branch);
  } catch { return false; }
}

/** Find a user by phone, tolerant of local vs international formats. */
async function findUserByPhoneLoose(phone: string) {
  const [u] = await db.select().from(usersTable)
    .where(inArray(usersTable.phone, phoneCandidates(phone))).limit(1);
  return u ?? null;
}

/**
 * Shared permission check for staff onboarding.
 * Returns { dealer, isManagerUser } or null after writing the error response.
 */
async function checkStaffAddPermission(req: import("express").Request, res: import("express").Response, dealerId: number, role: string) {
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return null; }

  const isAdminUser = user.role === "admin";
  if (!isAdminUser && dealer.status !== "approved") { res.status(403).json({ error: "Concession en attente d'approbation" }); return null; }
  const isOwnerUser = dealer.userId === user.id;

  let isManagerUser = false;
  if (!isOwnerUser && !isAdminUser) {
    const [managerRow] = await db.select({ id: dealerStaffTable.id })
      .from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id), eq(dealerStaffTable.role, 'manager' as any)))
      .limit(1);
    isManagerUser = !!managerRow;
  }
  if (!isOwnerUser && !isAdminUser && !isManagerUser) { res.status(403).json({ error: "Forbidden" }); return null; }
  if (isManagerUser && (role === "manager" || role === "owner")) { res.status(403).json({ error: "Managers cannot add managers" }); return null; }
  return { dealer, isManagerUser };
}

/**
 * POST /dealers/:id/staff/invite — step 1 of staff onboarding.
 * Target must already be a platform user; sends a one-time OTP to THEIR phone
 * so the owner can prove the person consents / is reachable before granting access.
 */
router.post("/dealers/:dealerId/staff/invite", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const parsed = AddDealerStaffBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const ok = await checkStaffAddPermission(req, res, dealerId, parsed.data.role);
  if (!ok) return;

  const targetUser = await findUserByPhoneLoose(parsed.data.phone);
  if (!targetUser) { res.status(404).json({ error: "Aucun utilisateur avec ce numéro. Le collaborateur doit d'abord créer un compte sur la plateforme." }); return; }

  const [existing] = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, targetUser.id))).limit(1);
  if (existing) { res.status(409).json({ error: "Cette personne fait déjà partie de l'équipe" }); return; }

  try {
    const { requestOtp } = await import("../services/auth.service.js");
    await requestOtp(targetUser.phone);
  } catch {
    res.status(500).json({ error: "Impossible d'envoyer le code de vérification" }); return;
  }
  res.json({ sent: true, name: targetUser.name ?? null });
});

// POST /dealers/:id/staff — step 2: requires the OTP received by the collaborator
router.post("/dealers/:dealerId/staff", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const parsed = AddDealerStaffBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const ok = await checkStaffAddPermission(req, res, dealerId, parsed.data.role);
  if (!ok) return;

  // Find user by phone — staff must already be a platform user (tolerant of local format)
  const targetUser = await findUserByPhoneLoose(parsed.data.phone);
  if (!targetUser) { res.status(404).json({ error: "Aucun utilisateur avec ce numéro. Le collaborateur doit d'abord créer un compte sur la plateforme." }); return; }

  // Duplicate guard
  const [existing] = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, targetUser.id))).limit(1);
  if (existing) { res.status(409).json({ error: "Cette personne fait déjà partie de l'équipe" }); return; }

  // Verify the one-time code sent to the collaborator's phone (proof of consent)
  const otpCode = typeof (req.body as any)?.otp === 'string' ? (req.body as any).otp.trim() : '';
  if (!otpCode) { res.status(400).json({ error: "Code de vérification requis" }); return; }
  const { twilioConfigured } = await import("../lib/twilio.js");
  const devBypass = !twilioConfigured && process.env.NODE_ENV !== "production" && otpCode === "000000";
  if (!devBypass) {
    const { findValidOtp, deleteOtpById } = await import("../repositories/auth.repository.js");
    const record = await findValidOtp(targetUser.phone, otpCode, new Date());
    if (!record) { res.status(400).json({ error: "Code de vérification invalide ou expiré" }); return; }
    await deleteOtpById(record.id);
  }

  // Optional branch/location assignment (id from the dealer's branches JSON)
  const branchRaw = (req.body as any)?.branch;
  const branch = typeof branchRaw === 'string' && branchRaw.trim() ? branchRaw.trim() : null;
  if (branch) {
    const [dealerRow] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
    if (!isValidBranch(dealerRow, branch)) { res.status(400).json({ error: "Emplacement invalide" }); return; }
  }

  const [staff] = await db.insert(dealerStaffTable).values({
    dealerId,
    userId: targetUser.id,
    role: parsed.data.role,
    branch,
  }).returning();

  res.status(201).json({
    ...staff,
    user: { id: targetUser.id, name: targetUser.name, phone: targetUser.phone },
  });
});

// PATCH /dealers/:id/staff/:staffId — change role and/or permissions
router.patch("/dealers/:dealerId/staff/:staffId", requireAuth, async (req, res): Promise<void> => {
  const rawDealer = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawStaff = Array.isArray(req.params.staffId) ? req.params.staffId[0] : req.params.staffId;
  const dealerId = parseInt(rawDealer, 10);
  const staffId = parseInt(rawStaff, 10);
  if (isNaN(dealerId) || isNaN(staffId)) { res.status(400).json({ error: "Invalid params" }); return; }

  const { role, permissions, photoUrl, branch } = req.body as { role?: string; permissions?: string[] | null; photoUrl?: string | null; branch?: string | null };
  const ASSIGNABLE_ROLES = ["seller", "manager", "general", "admin", "forecourt", "demarcheur", "driver"];
  if (role !== undefined && !ASSIGNABLE_ROLES.includes(role)) {
    res.status(400).json({ error: "Invalid role" }); return; // owner role is not assignable via API
  }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const _role = user.role === "admin" ? "owner" : await getDealerRole(user.id, dealer);
  if (_role !== "owner" && _role !== "manager") { res.status(403).json({ error: "Forbidden" }); return; }

  if (_role === "manager") {
    const [tRow] = await db.select({ role: dealerStaffTable.role }).from(dealerStaffTable).where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId))).limit(1);
    if (!tRow || tRow.role === "manager" || tRow.role === "owner" || role === "manager") {
      res.status(403).json({ error: "Managers can only manage non-manager staff" }); return;
    }
  }

  const patch: Record<string, any> = {};
  if (role !== undefined) patch.role = role;
  if (permissions !== undefined) patch.permissions = permissions === null ? null : JSON.stringify(permissions);
  if (photoUrl !== undefined) patch.photoUrl = photoUrl ?? null;
  if (branch !== undefined) {
    const b = (typeof branch === 'string' && branch.trim()) ? branch.trim() : null;
    if (!isValidBranch(dealer, b)) { res.status(400).json({ error: "Emplacement invalide" }); return; }
    patch.branch = b;
  }

  const [updated] = await db.update(dealerStaffTable).set(patch as any).where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId))).returning();
  if (!updated) { res.status(404).json({ error: "Staff member not found" }); return; }
  res.json({ ...updated, permissions: updated.permissions ? JSON.parse(updated.permissions) : null });
});

// DELETE /dealers/:dealerId/staff/:staffId/pin — manager/owner resets a staff member's PIN
router.delete("/dealers/:dealerId/staff/:staffId/pin", requireAuth, async (req, res): Promise<void> => {
  const rawDealer = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawStaff = Array.isArray(req.params.staffId) ? req.params.staffId[0] : req.params.staffId;
  const dealerId = parseInt(rawDealer, 10);
  const staffId = parseInt(rawStaff, 10);
  if (isNaN(dealerId) || isNaN(staffId)) { res.status(400).json({ error: "Invalid params" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const _role = user.role === "admin" ? "owner" : await getDealerRole(user.id, dealer);
  if (_role !== "owner" && _role !== "manager") { res.status(403).json({ error: "Forbidden" }); return; }

  const [targetRow] = await db.select().from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId))).limit(1);
  if (!targetRow) { res.status(404).json({ error: "Staff member not found" }); return; }

  await db.update(dealerStaffTable).set({ staffPin: null } as any)
    .where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId)));
  res.json({ success: true });
});

// DELETE /dealers/:id/staff/:staffId
router.delete("/dealers/:dealerId/staff/:staffId", requireAuth, async (req, res): Promise<void> => {
  const rawDealer = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawStaff = Array.isArray(req.params.staffId) ? req.params.staffId[0] : req.params.staffId;
  const dealerId = parseInt(rawDealer, 10);
  const staffId = parseInt(rawStaff, 10);
  if (isNaN(dealerId) || isNaN(staffId)) { res.status(400).json({ error: "Invalid params" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const _role = user.role === "admin" ? "owner" : await getDealerRole(user.id, dealer);
  if (_role !== "owner" && _role !== "manager") { res.status(403).json({ error: "Forbidden" }); return; }

  const [targetRow] = await db.select().from(dealerStaffTable).where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId))).limit(1);
  if (!targetRow) { res.status(404).json({ error: "Staff member not found" }); return; }
  // Managers can only remove sellers
  if (_role === "manager" && targetRow.role !== "seller") { res.status(403).json({ error: "Managers can only remove sellers" }); return; }
  // Last-owner guard: never orphan the dealership
  if (targetRow.role === "owner") {
    const owners = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.role, "owner" as any)));
    if (owners.length <= 1) { res.status(400).json({ error: "Impossible de retirer le dernier propriétaire de la concession" }); return; }
  }

  await db.delete(dealerStaffTable).where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId)));
  res.json({ success: true });
});

// ── Custom pages ──────────────────────────────────────────────────────────────

// GET /dealers/my/pages — authenticated dealer (MUST be before /:dealerId/pages)
router.get("/dealers/my/pages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealer = await resolveMyDealer(user.id);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["pages"]))) { res.status(403).json({ error: "Forbidden" }); return; }
  const pages = await db.select().from(dealerCustomPagesTable)
    .where(eq(dealerCustomPagesTable.dealerId, dealer.id))
    .orderBy(dealerCustomPagesTable.sortOrder, dealerCustomPagesTable.createdAt);
  res.json(pages);
});

// POST /dealers/my/pages — create page
router.post("/dealers/my/pages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const dealer = await resolveMyDealer(user.id);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["pages"]))) { res.status(403).json({ error: "Forbidden" }); return; }
  const { title, content, slug } = req.body;
  if (!title || !slug) { res.status(400).json({ error: "title and slug required" }); return; }
  const [page] = await db.insert(dealerCustomPagesTable)
    .values({ dealerId: dealer.id, title: String(title), content: content ? String(content) : null, slug: String(slug) })
    .returning();
  res.status(201).json(page);
});

// PATCH /dealers/my/pages/:pageId — update
router.patch("/dealers/my/pages/:pageId", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const pageId = parseInt(String(req.params.pageId), 10);
  if (isNaN(pageId)) { res.status(400).json({ error: "Invalid pageId" }); return; }
  const dealer = await resolveMyDealer(user.id);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["pages"]))) { res.status(403).json({ error: "Forbidden" }); return; }
  const [existing] = await db.select().from(dealerCustomPagesTable)
    .where(and(eq(dealerCustomPagesTable.id, pageId), eq(dealerCustomPagesTable.dealerId, dealer.id))).limit(1);
  if (!existing) { res.status(404).json({ error: "Page not found" }); return; }
  const set: Partial<typeof existing> = {};
  if (req.body.title !== undefined) set.title = String(req.body.title);
  if (req.body.content !== undefined) set.content = req.body.content ? String(req.body.content) : null;
  if (req.body.slug !== undefined) set.slug = String(req.body.slug);
  if (req.body.sortOrder !== undefined) set.sortOrder = Number(req.body.sortOrder);
  // If slug changed, migrate the banner URL stored in dealer displayOptions.pageBanners
  if (set.slug && set.slug !== existing.slug && dealer.displayOptions) {
    try {
      const dispOpts = JSON.parse(dealer.displayOptions);
      if (dispOpts.pageBanners?.[existing.slug]) {
        const bannerUrl = dispOpts.pageBanners[existing.slug];
        delete dispOpts.pageBanners[existing.slug];
        dispOpts.pageBanners[set.slug] = bannerUrl;
        await db.update(dealersTable)
          .set({ displayOptions: JSON.stringify(dispOpts) })
          .where(eq(dealersTable.id, dealer.id));
      }
    } catch { /* non-fatal — banner continues to work via fallback */ }
  }

  const [updated] = await db.update(dealerCustomPagesTable).set(set)
    .where(eq(dealerCustomPagesTable.id, pageId)).returning();
  res.json(updated);
});

// DELETE /dealers/my/pages/:pageId
router.delete("/dealers/my/pages/:pageId", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const pageId = parseInt(String(req.params.pageId), 10);
  if (isNaN(pageId)) { res.status(400).json({ error: "Invalid pageId" }); return; }
  const dealer = await resolveMyDealer(user.id);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["pages"]))) { res.status(403).json({ error: "Forbidden" }); return; }
  await db.delete(dealerCustomPagesTable)
    .where(and(eq(dealerCustomPagesTable.id, pageId), eq(dealerCustomPagesTable.dealerId, dealer.id)));
  res.json({ success: true });
});

// GET /dealers/:dealerId/pages — public (MUST be after /my/pages)
router.get("/dealers/:dealerId/pages", async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const pages = await db.select().from(dealerCustomPagesTable)
    .where(eq(dealerCustomPagesTable.dealerId, dealerId))
    .orderBy(dealerCustomPagesTable.sortOrder, dealerCustomPagesTable.createdAt);
  res.json(pages);
});

// GET /dealers/:dealerId/follow — check if following
router.get('/dealers/:dealerId/follow', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const user = (req as AuthenticatedRequest).user;
  const row = await db.query.dealerFollowersTable.findFirst({
    where: and(eq(dealerFollowersTable.userId, user.id), eq(dealerFollowersTable.dealerId, dealerId)),
  });
  const countResult = await db.select({ count: sql`count(*)` }).from(dealerFollowersTable)
    .where(eq(dealerFollowersTable.dealerId, dealerId));
  res.json({ following: !!row, followerCount: Number(countResult[0]?.count ?? 0) });
});

// POST /dealers/:dealerId/follow
router.post('/dealers/:dealerId/follow', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const user = (req as AuthenticatedRequest).user;
  await db.insert(dealerFollowersTable).values({ userId: user.id, dealerId }).onConflictDoNothing();
  res.json({ ok: true });
});

// DELETE /dealers/:dealerId/follow
router.delete('/dealers/:dealerId/follow', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const user = (req as AuthenticatedRequest).user;
  await db.delete(dealerFollowersTable)
    .where(and(eq(dealerFollowersTable.userId, user.id), eq(dealerFollowersTable.dealerId, dealerId)));
  res.json({ ok: true });
});

// ── CSV helpers ────────────────────────────────────────────────────────────────

/** Read a multipart/form-data request body and extract the named file field as UTF-8 text. */
function extractMultipartFile(req: import("express").Request, fieldName: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const contentType = req.headers['content-type'] ?? '';
    const boundaryMatch = contentType.match(/boundary=([^\s;]+)/);
    if (!boundaryMatch) { reject(new Error('Missing multipart boundary')); return; }
    const boundary = boundaryMatch[1];

    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('error', reject);
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks);
        const delimBuf = Buffer.from(`--${boundary}`);
        // Split parts by boundary
        const parts: Buffer[] = [];
        let start = 0;
        while (start < body.length) {
          const idx = body.indexOf(delimBuf, start);
          if (idx === -1) break;
          const partStart = idx + delimBuf.length;
          // Skip CRLF after boundary
          let contentStart = partStart;
          if (body[contentStart] === 0x0d && body[contentStart + 1] === 0x0a) contentStart += 2;
          else if (body[contentStart] === 0x0a) contentStart += 1;
          // Check if it's the closing boundary (--)
          if (body[contentStart] === 0x2d && body[contentStart + 1] === 0x2d) { break; }
          parts.push(body.slice(contentStart));
          start = partStart;
        }
        for (const part of parts) {
          // Find double CRLF separating headers from body
          const doubleCRLF = part.indexOf('\r\n\r\n');
          const doubleLF = part.indexOf('\n\n');
          const sep = doubleCRLF !== -1 ? doubleCRLF : doubleLF;
          if (sep === -1) continue;
          const headerSection = part.slice(0, sep).toString('utf8');
          const sepLen = doubleCRLF !== -1 ? 4 : 2;
          // Find end: next boundary in this slice
          const nextBoundary = part.indexOf(`\r\n--${boundary}`, sep + sepLen);
          const nextBoundaryLF = part.indexOf(`\n--${boundary}`, sep + sepLen);
          let bodyEnd = part.length;
          if (nextBoundary !== -1) bodyEnd = nextBoundary;
          else if (nextBoundaryLF !== -1) bodyEnd = nextBoundaryLF;
          const partBody = part.slice(sep + sepLen, bodyEnd);
          // Check Content-Disposition for our field name
          const dispMatch = headerSection.match(/content-disposition:\s*form-data[^;]*;[^"]*name="([^"]+)"/i);
          if (dispMatch && dispMatch[1] === fieldName) {
            resolve(partBody.toString('utf8'));
            return;
          }
        }
        reject(new Error(`Field "${fieldName}" not found in multipart body`));
      } catch (err) {
        reject(err);
      }
    });
  });
}

/** Parse a simple CSV string (no escaped newlines inside quoted fields). */
function parseCSV(text: string): string[][] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  return lines
    .filter(l => l.trim().length > 0)
    .map(line => {
      const cols: string[] = [];
      let cur = '';
      let inQuote = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuote) {
          if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
          else if (ch === '"') { inQuote = false; }
          else { cur += ch; }
        } else {
          if (ch === '"') { inQuote = true; }
          else if (ch === ',') { cols.push(cur.trim()); cur = ''; }
          else { cur += ch; }
        }
      }
      cols.push(cur.trim());
      return cols;
    });
}

// POST /dealers/:dealerId/listings — internal listing creation from the pro dashboard.
// The listing is attached to the dealership (dealerId set), unlike the public
// /sell flow which always creates a personal listing.
router.post('/dealers/:dealerId/listings', requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: 'Invalid dealerId' }); return; }

  const user = (req as AuthenticatedRequest).user;

  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (dealer.status !== 'approved') { res.status(403).json({ error: 'Dealer not approved' }); return; }

  // Admin, or dealer member with the 'annonces' section permission
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['annonces']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }

  const b = (req.body ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown): number => (typeof v === 'number' ? v : parseInt(String(v ?? ''), 10));

  const title = str(b.title);
  const make  = str(b.make);
  const model = str(b.model);
  const year  = num(b.year);
  const price = num(b.price);
  const errors: string[] = [];
  if (!title) errors.push('title is required');
  if (!make)  errors.push('make is required');
  if (isNaN(year) || year < 1900 || year > new Date().getFullYear() + 2) errors.push('year must be a valid year');
  if (isNaN(price) || price < 0) errors.push('price must be a non-negative number');
  if (errors.length > 0) { res.status(400).json({ error: errors.join('; ') }); return; }

  const VALID_FUEL = ['essence', 'diesel', 'hybride', 'electrique', 'gpl', 'autre'];
  const VALID_VEHICLE = ['car', 'van', 'motorbike', 'ev'];
  const VALID_LISTING_TYPE = ['sale', 'rental', 'both'];
  const fuelRaw = str(b.fuelType).toLowerCase();
  const vehicleRaw = str(b.vehicleType).toLowerCase();
  const listingTypeRaw = str(b.listingType).toLowerCase();
  const mileageParsed = num(b.mileage);
  const doorsParsed = num(b.doors);
  const originalPriceParsed = num(b.originalPrice);
  const dailyRateParsed = num(b.dailyRate);
  const strArray = (v: unknown, max: number): string[] =>
    Array.isArray(v) ? (v as unknown[]).filter((i): i is string => typeof i === 'string').slice(0, max) : [];
  const images = strArray(b.images, 20);
  const features = strArray(b.features, 50);
  const paymentMethods = strArray(b.paymentMethods, 10);
  const sellerTags = strArray(b.sellerTags, 5);

  // Optional auction block — the seller chooses at deposit time whether the
  // vehicle goes to the eBay-style auction section instead of a classic sale.
  let auctionParams: { startingBid: number; reservePrice: number | null; durationDays: number } | null = null;
  if (b.auction && typeof b.auction === 'object') {
    const a = b.auction as Record<string, unknown>;
    const startingBid = num(a.startingBid);
    const durationDays = num(a.durationDays);
    if (isNaN(startingBid) || startingBid < 100000) {
      res.status(400).json({ error: 'La mise de départ doit être >= 100 000 FCFA' }); return;
    }
    if (isNaN(durationDays) || durationDays < 1 || durationDays > 7) {
      res.status(400).json({ error: "La durée de l'enchère doit être entre 1 et 7 jours" }); return;
    }
    const reserve = num(a.reservePrice);
    auctionParams = { startingBid, reservePrice: !isNaN(reserve) && reserve > 0 ? reserve : null, durationDays };
  }

  const [listing] = await db.insert(listingsTable).values({
    userId: user.id,
    dealerId,
    title,
    make,
    model: model || make,
    year,
    price,
    mileage: !isNaN(mileageParsed) ? mileageParsed : undefined,
    fuelType: (VALID_FUEL.includes(fuelRaw) ? fuelRaw : undefined) as any,
    transmission: str(b.transmission) || undefined,
    location: str(b.location) || dealer.city || '',
    description: str(b.description) || null,
    vehicleType: (VALID_VEHICLE.includes(vehicleRaw) ? vehicleRaw : 'car') as any,
    condition: (str(b.condition) === 'new' ? 'new' : 'used') as any,
    images,
    features,
    paymentMethods,
    sellerTags,
    engineSize: str(b.engineSize) || undefined,
    engineVariant: str(b.engineVariant) || undefined,
    color: str(b.color) || undefined,
    doors: !isNaN(doorsParsed) && doorsParsed >= 2 && doorsParsed <= 5 ? doorsParsed : undefined,
    bodyType: str(b.bodyType) || undefined,
    originalPrice: !isNaN(originalPriceParsed) && originalPriceParsed > 0 ? originalPriceParsed : undefined,
    videoUrl: str(b.videoUrl).startsWith('http') ? str(b.videoUrl) : undefined,
    vin: str(b.vin) ? str(b.vin).toUpperCase().slice(0, 17) : undefined,
    storefrontTag: str(b.storefrontTag) || undefined,
    hasWarranty: b.hasWarranty === true,
    firstOwner: b.firstOwner === true,
    isNegotiable: b.isNegotiable === true,
    isUrgent: b.isUrgent === true,
    listingType: VALID_LISTING_TYPE.includes(listingTypeRaw) ? listingTypeRaw : 'sale',
    dailyRate: (listingTypeRaw === 'rental' || listingTypeRaw === 'both') && !isNaN(dailyRateParsed) && dailyRateParsed > 0 ? dailyRateParsed : undefined,
    // ── Rental conditions ────────────────────────────────────────────────────
    withDriver: (listingTypeRaw === 'rental' || listingTypeRaw === 'both') ? (b.withDriver === true || b.withDriver === 'true' ? 'true' : 'false') : undefined,
    rentalAmenities: (listingTypeRaw === 'rental' || listingTypeRaw === 'both') && Array.isArray(b.rentalAmenities) && (b.rentalAmenities as unknown[]).length > 0 ? JSON.stringify((b.rentalAmenities as unknown[]).filter((f): f is string => typeof f === 'string').slice(0, 20)) : undefined,
    rentalDeposit: (listingTypeRaw === 'rental' || listingTypeRaw === 'both') && !isNaN(num(b.rentalDeposit)) && num(b.rentalDeposit) > 0 ? Math.round(num(b.rentalDeposit)) : undefined,
    rentalMinDays: (listingTypeRaw === 'rental' || listingTypeRaw === 'both') && !isNaN(num(b.rentalMinDays)) && num(b.rentalMinDays) >= 1 ? Math.round(num(b.rentalMinDays)) : undefined,
    status: 'pending',
  }).returning();

  let auction: typeof auctionsTable.$inferSelect | null = null;
  if (auctionParams) {
    const now = new Date();
    [auction] = await db.insert(auctionsTable).values({
      listingId: listing.id,
      sellerId: user.id,
      startingBid: auctionParams.startingBid,
      reservePrice: auctionParams.reservePrice,
      incrementMin: 50000,
      startsAt: now,
      endsAt: new Date(now.getTime() + auctionParams.durationDays * 24 * 60 * 60 * 1000),
      status: 'live',
    }).returning();
  }

  res.status(201).json({ ...listing, auction });
});

// GET /dealers/:dealerId/auctions — auctions on this dealership's listings (pro space)
router.get('/dealers/:dealerId/auctions', requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: 'Invalid dealer id' }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['annonces']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }

  const rows = await db
    .select({
      id: auctionsTable.id,
      listingId: auctionsTable.listingId,
      listingTitle: listingsTable.title,
      listingStatus: listingsTable.status,
      startingBid: auctionsTable.startingBid,
      reservePrice: auctionsTable.reservePrice,
      currentBid: auctionsTable.currentBid,
      status: auctionsTable.status,
      startsAt: auctionsTable.startsAt,
      endsAt: auctionsTable.endsAt,
      winnerId: auctionsTable.winnerId,
      winnerName: usersTable.name,
      winnerPhone: usersTable.phone,
      bidCount: sql<number>`(SELECT count(*)::int FROM auction_bids ab WHERE ab.auction_id = ${auctionsTable.id})`,
      watcherCount: sql<number>`(SELECT count(*)::int FROM auction_watchers aw WHERE aw.auction_id = ${auctionsTable.id})`,
      lastBidAt: sql<string | null>`(SELECT max(ab.created_at) FROM auction_bids ab WHERE ab.auction_id = ${auctionsTable.id})`,
    })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .leftJoin(usersTable, eq(auctionsTable.winnerId, usersTable.id))
    .where(eq(listingsTable.dealerId, dealerId))
    .orderBy(desc(auctionsTable.endsAt))
    .limit(50);

  res.json(rows);
});

// ── Pro-space messagerie: conversations on the dealership's listings ─────────

async function loadDealerConversation(dealerId: number, convId: number) {
  const [row] = await db
    .select({ conv: conversationsTable, listingDealerId: listingsTable.dealerId })
    .from(conversationsTable)
    .innerJoin(listingsTable, eq(conversationsTable.listingId, listingsTable.id))
    .where(eq(conversationsTable.id, convId))
    .limit(1);
  if (!row || row.listingDealerId !== dealerId) return null;
  return row.conv;
}

// GET /dealers/:dealerId/conversations — buyer conversations on dealership listings
router.get('/dealers/:dealerId/conversations', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: 'Invalid dealer id' }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['leads']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }

  const rows = await db
    .select({
      id: conversationsTable.id,
      listingId: conversationsTable.listingId,
      buyerId: conversationsTable.buyerId,
      sellerId: conversationsTable.sellerId,
      lastMessageAt: conversationsTable.lastMessageAt,
      createdAt: conversationsTable.createdAt,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
      buyerName: usersTable.name,
      buyerAvatarUrl: usersTable.avatarUrl,
      lastMessageBody: sql<string | null>`(SELECT m.body FROM messages m WHERE m.conversation_id = ${conversationsTable.id} ORDER BY m.created_at DESC LIMIT 1)`,
      lastMessageFromBuyer: sql<boolean>`(SELECT m.sender_id = ${conversationsTable.buyerId} FROM messages m WHERE m.conversation_id = ${conversationsTable.id} ORDER BY m.created_at DESC LIMIT 1)`,
      unreadCount: sql<number>`(SELECT count(*)::int FROM messages m WHERE m.conversation_id = ${conversationsTable.id} AND m.sender_id = ${conversationsTable.buyerId} AND m.read_at IS NULL)`,
    })
    .from(conversationsTable)
    .innerJoin(listingsTable, eq(conversationsTable.listingId, listingsTable.id))
    .innerJoin(usersTable, eq(conversationsTable.buyerId, usersTable.id))
    .where(eq(listingsTable.dealerId, dealerId))
    .orderBy(desc(conversationsTable.lastMessageAt))
    .limit(100);

  res.json(rows);
});

// GET /dealers/:dealerId/conversations/:convId/messages — thread (marks buyer messages read)
router.get('/dealers/:dealerId/conversations/:convId/messages', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const convId = parseInt(String(req.params.convId), 10);
  if (isNaN(dealerId) || isNaN(convId)) { res.status(400).json({ error: 'Invalid id' }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['leads']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }
  const conv = await loadDealerConversation(dealerId, convId);
  if (!conv) { res.status(404).json({ error: 'Conversation not found' }); return; }

  const msgs = await db.select().from(messagesTable)
    .where(eq(messagesTable.conversationId, convId))
    .orderBy(asc(messagesTable.createdAt))
    .limit(500);

  // Mark buyer messages as read (the dealership has now seen them)
  await db.update(messagesTable)
    .set({ readAt: new Date() })
    .where(and(
      eq(messagesTable.conversationId, convId),
      eq(messagesTable.senderId, conv.buyerId),
      sql`${messagesTable.readAt} IS NULL`,
    ));

  res.json(msgs.map(m => ({ ...m, fromBuyer: m.senderId === conv.buyerId })));
});

// POST /dealers/:dealerId/conversations/:convId/messages — reply as the dealership
router.post('/dealers/:dealerId/conversations/:convId/messages', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const convId = parseInt(String(req.params.convId), 10);
  if (isNaN(dealerId) || isNaN(convId)) { res.status(400).json({ error: 'Invalid id' }); return; }
  const body = String(req.body?.body ?? '').trim();
  const imageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() : null;
  const documentUrl = req.body?.documentUrl ? String(req.body.documentUrl).trim() : null;
  const documentName = req.body?.documentName ? String(req.body.documentName).trim().slice(0, 120) : null;
  const validAttachment = (u: string | null) => !u || u.startsWith('/api/storage/objects/message-attachments/');
  if (!validAttachment(imageUrl) || !validAttachment(documentUrl)) { res.status(400).json({ error: 'URL de pièce jointe invalide' }); return; }
  if (!body && !imageUrl && !documentUrl) { res.status(400).json({ error: 'body required' }); return; }
  if (body.length > 2000) { res.status(400).json({ error: 'Message trop long (2000 caractères max)' }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['leads']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }
  const conv = await loadDealerConversation(dealerId, convId);
  if (!conv) { res.status(404).json({ error: 'Conversation not found' }); return; }

  // Bilateral block check — same rule as the normal messaging endpoint: if
  // either participant blocked the other, the dealership may not message.
  const blocks = await db.select({ id: blocksTable.id }).from(blocksTable)
    .where(or(
      and(eq(blocksTable.blockerId, conv.buyerId), eq(blocksTable.blockedId, conv.sellerId)),
      and(eq(blocksTable.blockerId, conv.sellerId), eq(blocksTable.blockedId, conv.buyerId)),
    )).limit(1);
  if (blocks.length > 0) { res.status(403).json({ error: 'Messaging is blocked' }); return; }

  // The reply is sent in the dealership's voice: the conversation's seller
  // participant (the listing owner), so the buyer sees one consistent contact.
  const [message] = await db.insert(messagesTable)
    .values({
      conversationId: convId, senderId: conv.sellerId, body: body || ' ',
      ...(imageUrl ? { imageUrl } : {}),
      ...(documentUrl ? { documentUrl, documentName: documentName || 'Document' } : {}),
    })
    .returning();
  await db.update(conversationsTable)
    .set({ lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, convId));

  // Notify the buyer (in-app + push, respecting their message preferences)
  const notifTitle = '💬 Nouveau message';
  const notifBody = body ? (body.length > 80 ? body.slice(0, 77) + '…' : body) : (documentUrl ? '📎 Document' : '📷 Photo');
  const notifUrl = `/messages/${convId}`;
  await createNotification({ userId: conv.buyerId, type: 'message', title: notifTitle, body: notifBody, url: notifUrl });
  ;(async () => {
    try {
      const [buyer] = await db.select({ notificationPrefs: usersTable.notificationPrefs })
        .from(usersTable).where(eq(usersTable.id, conv.buyerId)).limit(1);
      const prefs = parseNotifPrefs(buyer?.notificationPrefs);
      if (!prefs.messages) return;
      await sendPushToUser(conv.buyerId, { title: notifTitle, body: notifBody, url: notifUrl }).catch(() => {});
    } catch { /* non-critical */ }
  })();

  res.status(201).json(message);
});

// POST /dealers/:dealerId/auctions/:auctionId/relaunch — re-run an ended auction with no winner
router.post('/dealers/:dealerId/auctions/:auctionId/relaunch', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const auctionId = parseInt(String(req.params.auctionId), 10);
  if (isNaN(dealerId) || isNaN(auctionId)) { res.status(400).json({ error: 'Invalid id' }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['annonces']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }

  const [src] = await db
    .select({ auction: auctionsTable, listingDealerId: listingsTable.dealerId, listingStatus: listingsTable.status })
    .from(auctionsTable)
    .innerJoin(listingsTable, eq(auctionsTable.listingId, listingsTable.id))
    .where(eq(auctionsTable.id, auctionId))
    .limit(1);
  if (!src || src.listingDealerId !== dealerId) { res.status(404).json({ error: 'Enchère introuvable' }); return; }
  if (src.auction.status !== 'ended' || src.auction.winnerId != null) {
    res.status(400).json({ error: 'Seules les enchères terminées sans acquéreur peuvent être relancées' }); return;
  }
  if (src.listingStatus !== 'live') {
    res.status(400).json({ error: "L'annonce n'est plus active" }); return;
  }
  // Same duration as the original run, clamped to 1–7 days
  const origMs = new Date(src.auction.endsAt).getTime() - new Date(src.auction.startsAt).getTime();
  const durationMs = Math.min(Math.max(origMs, 24 * 3600_000), 7 * 24 * 3600_000);
  const now = new Date();

  // Atomic duplicate check + insert: a per-listing advisory lock inside a
  // transaction makes simultaneous relaunch requests mutually exclusive.
  let created: typeof auctionsTable.$inferSelect | undefined;
  try {
    created = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(874001, ${src.auction.listingId})`);
      const [existing] = await tx.select({ id: auctionsTable.id }).from(auctionsTable)
        .where(and(
          eq(auctionsTable.listingId, src.auction.listingId),
          inArray(auctionsTable.status, ['live', 'scheduled']),
        )).limit(1);
      if (existing) throw new Error('DUPLICATE_AUCTION');
      const [row] = await tx.insert(auctionsTable).values({
        listingId: src.auction.listingId,
        sellerId: src.auction.sellerId,
        startingBid: src.auction.startingBid,
        reservePrice: src.auction.reservePrice,
        incrementMin: src.auction.incrementMin,
        startsAt: now,
        endsAt: new Date(now.getTime() + durationMs),
        status: 'live',
      }).returning();
      return row;
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_AUCTION') {
      res.status(409).json({ error: 'Une enchère est déjà en cours sur cette annonce' }); return;
    }
    throw err;
  }

  res.status(201).json(created);
});

// PATCH /dealers/:dealerId/listings/:listingId — internal edit from the pro dashboard.
// Strictly scoped to dealership listings: the target row must carry this dealerId.
// Personal listings (dealer_id NULL) are never editable through this route.
router.patch('/dealers/:dealerId/listings/:listingId', requireAuth, async (req, res): Promise<void> => {
  const rawD = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawL = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const dealerId = parseInt(rawD, 10);
  const listingId = parseInt(rawL, 10);
  if (isNaN(dealerId) || isNaN(listingId)) { res.status(400).json({ error: 'Invalid id' }); return; }

  const user = (req as AuthenticatedRequest).user;

  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }

  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['annonces']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }

  // The listing must belong to THIS dealership — personal listings are out of scope.
  const [existing] = await db.select().from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealerId)))
    .limit(1);
  if (!existing) { res.status(404).json({ error: 'Listing not found for this dealer' }); return; }

  const b = (req.body ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown): number => (typeof v === 'number' ? v : parseInt(String(v ?? ''), 10));
  const strArray = (v: unknown, max: number): string[] =>
    Array.isArray(v) ? (v as unknown[]).filter((i): i is string => typeof i === 'string').slice(0, max) : [];

  const VALID_FUEL = ['essence', 'diesel', 'hybride', 'electrique', 'gpl', 'autre'];
  const VALID_VEHICLE = ['car', 'van', 'motorbike', 'ev'];
  const VALID_LISTING_TYPE = ['sale', 'rental', 'both'];

  const updates: Record<string, unknown> = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);

  if (has('title')) { const v = str(b.title); if (!v) { res.status(400).json({ error: 'title cannot be empty' }); return; } updates.title = v; }
  if (has('make'))  { const v = str(b.make);  if (!v) { res.status(400).json({ error: 'make cannot be empty' });  return; } updates.make = v; }
  if (has('model')) updates.model = str(b.model) || str(b.make) || existing.make;
  if (has('year'))  { const v = num(b.year);  if (isNaN(v) || v < 1900 || v > new Date().getFullYear() + 2) { res.status(400).json({ error: 'invalid year' }); return; } updates.year = v; }
  if (has('price')) { const v = num(b.price); if (isNaN(v) || v < 0) { res.status(400).json({ error: 'invalid price' }); return; } updates.price = v; }
  if (has('mileage')) { const v = num(b.mileage); updates.mileage = !isNaN(v) ? v : null; }
  if (has('fuelType')) { const v = str(b.fuelType).toLowerCase(); updates.fuelType = VALID_FUEL.includes(v) ? v : null; }
  if (has('transmission')) updates.transmission = str(b.transmission) || null;
  if (has('location')) updates.location = str(b.location) || dealer.city || existing.location;
  if (has('description')) updates.description = str(b.description) || null;
  if (has('vehicleType')) { const v = str(b.vehicleType).toLowerCase(); if (VALID_VEHICLE.includes(v)) updates.vehicleType = v; }
  if (has('condition')) updates.condition = str(b.condition) === 'new' ? 'new' : 'used';
  if (has('images')) updates.images = strArray(b.images, 20);
  if (has('features')) updates.features = strArray(b.features, 50);
  if (has('paymentMethods')) updates.paymentMethods = strArray(b.paymentMethods, 10);
  if (has('sellerTags')) updates.sellerTags = strArray(b.sellerTags, 5);
  if (has('engineSize')) updates.engineSize = str(b.engineSize) || null;
  if (has('engineVariant')) updates.engineVariant = str(b.engineVariant) || null;
  if (has('color')) updates.color = str(b.color) || null;
  if (has('doors')) { const v = num(b.doors); updates.doors = !isNaN(v) && v >= 2 && v <= 5 ? v : null; }
  if (has('bodyType')) updates.bodyType = str(b.bodyType) || null;
  if (has('originalPrice')) { const v = num(b.originalPrice); updates.originalPrice = !isNaN(v) && v > 0 ? v : null; }
  if (has('videoUrl')) updates.videoUrl = str(b.videoUrl).startsWith('http') ? str(b.videoUrl) : null;
  if (has('vin')) updates.vin = str(b.vin) ? str(b.vin).toUpperCase().slice(0, 17) : null;
  if (has('storefrontTag')) updates.storefrontTag = str(b.storefrontTag) || null;
  if (has('hasWarranty')) updates.hasWarranty = b.hasWarranty === true;
  if (has('firstOwner')) updates.firstOwner = b.firstOwner === true;
  if (has('isNegotiable')) updates.isNegotiable = b.isNegotiable === true;
  if (has('isUrgent')) updates.isUrgent = b.isUrgent === true;
  if (has('listingType')) {
    const v = str(b.listingType).toLowerCase();
    if (VALID_LISTING_TYPE.includes(v)) updates.listingType = v;
  }
  if (has('dailyRate')) {
    const v = num(b.dailyRate);
    const lt = (updates.listingType as string) ?? existing.listingType;
    updates.dailyRate = (lt === 'rental' || lt === 'both') && !isNaN(v) && v > 0 ? v : null;
  }
  if (has('withDriver')) updates.withDriver = b.withDriver === true || b.withDriver === 'true' ? 'true' : 'false';
  if (has('rentalAmenities')) {
    updates.rentalAmenities = Array.isArray(b.rentalAmenities) && (b.rentalAmenities as unknown[]).length > 0
      ? JSON.stringify((b.rentalAmenities as unknown[]).filter((f): f is string => typeof f === 'string').slice(0, 20))
      : null;
  }
  if (has('rentalDeposit')) { const v = num(b.rentalDeposit); updates.rentalDeposit = !isNaN(v) && v > 0 ? Math.round(v) : null; }
  if (has('rentalMinDays')) { const v = num(b.rentalMinDays); updates.rentalMinDays = !isNaN(v) && v >= 1 && v <= 365 ? Math.round(v) : null; }

  if (Object.keys(updates).length === 0) { res.status(400).json({ error: 'No valid fields to update' }); return; }

  // Rejected listings go back into the validation queue after an edit
  if (existing.status === 'rejected') { updates.status = 'pending'; updates.rejectionReason = null; }

  const [updated] = await db.update(listingsTable)
    .set(updates as any)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealerId)))
    .returning();

  res.json(updated);
});

// POST /dealers/:dealerId/listings/:listingId/duplicate — dealer-scoped duplicate.
// Unlike the generic /listings/:id/duplicate (which only authorizes the creating
// user), this authorizes by dealership membership so any staff with the
// 'annonces' permission can duplicate a colleague's dealership listing.
router.post('/dealers/:dealerId/listings/:listingId/duplicate', requireAuth, async (req, res): Promise<void> => {
  const rawD = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawL = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const dealerId = parseInt(rawD, 10);
  const listingId = parseInt(rawL, 10);
  if (isNaN(dealerId) || isNaN(listingId)) { res.status(400).json({ error: 'Invalid id' }); return; }

  const user = (req as AuthenticatedRequest).user;

  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (dealer.status !== 'approved') { res.status(403).json({ error: 'Dealer not approved' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['annonces']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }

  const [src] = await db.select().from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealerId)))
    .limit(1);
  if (!src) { res.status(404).json({ error: 'Listing not found for this dealer' }); return; }

  const [dup] = await db.insert(listingsTable).values({
    userId: user.id,
    dealerId,
    title: `${src.title} (copie)`,
    make: src.make, model: src.model, year: src.year, price: src.price,
    mileage: src.mileage, location: src.location,
    vehicleType: src.vehicleType, condition: src.condition, fuelType: src.fuelType,
    engineSize: src.engineSize, engineVariant: src.engineVariant, color: src.color,
    transmission: src.transmission, doors: src.doors, bodyType: src.bodyType,
    description: src.description, images: src.images, features: src.features,
    paymentMethods: src.paymentMethods, sellerTags: src.sellerTags,
    videoUrl: src.videoUrl, vin: null, storefrontTag: src.storefrontTag,
    hasWarranty: src.hasWarranty, firstOwner: src.firstOwner,
    isNegotiable: src.isNegotiable, isUrgent: src.isUrgent,
    listingType: src.listingType, dailyRate: src.dailyRate,
    withDriver: src.withDriver, rentalAmenities: src.rentalAmenities,
    rentalDeposit: src.rentalDeposit, rentalMinDays: src.rentalMinDays,
    durationDays: src.durationDays,
    status: 'pending',
  }).returning();

  res.status(201).json(dup);
});

// POST /dealers/:dealerId/listings/import-csv
router.post('/dealers/:dealerId/listings/import-csv', requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: 'Invalid dealerId' }); return; }

  const user = (req as AuthenticatedRequest).user;

  // Verify dealer ownership (owner or admin)
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }

  // Check if user is the dealer owner, a staff member, or admin
  let authorized = dealer.userId === user.id || user.role === 'admin';
  if (!authorized) {
    const [staff] = await db.select().from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id)))
      .limit(1);
    authorized = !!staff;
  }
  if (!authorized) { res.status(403).json({ error: 'Forbidden' }); return; }

  // Parse the multipart body to extract CSV text
  let csvText: string;
  try {
    csvText = await extractMultipartFile(req, 'file');
  } catch (err: any) {
    res.status(400).json({ error: `Failed to read uploaded file: ${err?.message ?? 'unknown error'}` });
    return;
  }

  // Parse CSV
  const rows = parseCSV(csvText);
  if (rows.length === 0) { res.status(400).json({ error: 'CSV file is empty' }); return; }

  // Expected header: title,make,model,year,price,mileage,fuel,transmission,location,description
  const header = rows[0].map(h => h.toLowerCase().replace(/\s+/g, ''));
  const dataRows = rows.slice(1);

  if (dataRows.length === 0) { res.status(400).json({ error: 'CSV contains no data rows' }); return; }
  if (dataRows.length > 50) { res.status(400).json({ error: 'Maximum 50 rows per import' }); return; }

  const colIndex = (name: string): number => header.indexOf(name);
  const idxTitle        = colIndex('title');
  const idxMake         = colIndex('make');
  const idxModel        = colIndex('model');
  const idxYear         = colIndex('year');
  const idxPrice        = colIndex('price');
  const idxMileage      = colIndex('mileage');
  const idxFuel         = colIndex('fuel');
  const idxTransmission = colIndex('transmission');
  const idxLocation     = colIndex('location');
  const idxDescription  = colIndex('description');

  const VALID_FUEL_TYPES = ['essence', 'diesel', 'hybride', 'electrique', 'gpl', 'autre'] as const;
  type FuelType = typeof VALID_FUEL_TYPES[number];

  let imported = 0;
  const errors: Array<{ row: number; message: string }> = [];

  for (let i = 0; i < dataRows.length; i++) {
    const rowNum = i + 2; // 1-based, row 1 is header
    const cols = dataRows[i];

    const get = (idx: number): string => (idx >= 0 && idx < cols.length ? cols[idx] ?? '' : '');

    const title        = get(idxTitle);
    const make         = get(idxMake);
    const model        = get(idxModel);
    const yearStr      = get(idxYear);
    const priceStr     = get(idxPrice);
    const mileageStr   = get(idxMileage);
    const fuelRaw      = get(idxFuel).toLowerCase();
    const transmission = get(idxTransmission);
    const location     = get(idxLocation) || dealer.city || '';
    const description  = get(idxDescription) || null;

    // Validate required fields
    const rowErrors: string[] = [];
    if (!title) rowErrors.push('title is required');
    if (!make)  rowErrors.push('make is required');
    const year = parseInt(yearStr, 10);
    if (!yearStr || isNaN(year) || year < 1900 || year > new Date().getFullYear() + 2) {
      rowErrors.push('year must be a valid 4-digit year');
    }
    const price = parseInt(priceStr, 10);
    if (!priceStr || isNaN(price) || price < 0) {
      rowErrors.push('price must be a non-negative number');
    }

    if (rowErrors.length > 0) {
      errors.push({ row: rowNum, message: rowErrors.join('; ') });
      continue;
    }

    const mileageParsed = mileageStr ? parseInt(mileageStr, 10) : NaN;
    const mileage = !isNaN(mileageParsed) ? mileageParsed : undefined;
    const fuelType: FuelType | null = VALID_FUEL_TYPES.includes(fuelRaw as FuelType)
      ? (fuelRaw as FuelType) : null;

    try {
      await db.insert(listingsTable).values({
        userId: user.id,
        dealerId,
        title,
        make,
        model: model || make,
        year,
        price,
        mileage,
        fuelType: fuelType ?? undefined,
        transmission: transmission || undefined,
        location,
        description,
        vehicleType: 'car',
        condition: 'used',
        status: 'pending',
      });
      imported++;
    } catch (err: any) {
      errors.push({ row: rowNum, message: `Database error: ${err?.message ?? 'unknown'}` });
    }
  }

  res.json({ imported, errors });
});

// GET /dealers/:dealerId/statement?month=YYYY-MM — monthly financial statement (owner only)
router.get("/dealers/:dealerId/statement", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const user = (req as AuthenticatedRequest).user;

  // Load dealer and verify ownership
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (dealer.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  // Parse month param (YYYY-MM), default to current month
  const monthParam = String(req.query.month ?? "");
  let year: number, month: number;
  if (/^\d{4}-\d{2}$/.test(monthParam)) {
    [year, month] = monthParam.split("-").map(Number);
  } else {
    const now = new Date();
    year = now.getFullYear();
    month = now.getMonth() + 1;
  }

  const firstDay = new Date(year, month - 1, 1);
  const firstDayNext = new Date(year, month, 1);

  // French month names
  const FRENCH_MONTHS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
  const period = `${FRENCH_MONTHS[month - 1]} ${year}`;

  // Query listings created this month for this dealer
  const listings = await db
    .select({
      id: listingsTable.id,
      title: listingsTable.title,
      status: listingsTable.status,
      publishedAt: listingsTable.createdAt,
      views: listingsTable.views,
    })
    .from(listingsTable)
    .where(and(
      eq(listingsTable.dealerId, dealerId),
      gte(listingsTable.createdAt, firstDay),
      lt(listingsTable.createdAt, firstDayNext),
    ))
    .orderBy(desc(listingsTable.createdAt));

  // Get saved counts for each listing
  const listingIds = listings.map(l => l.id);
  const savedCounts = listingIds.length > 0
    ? await db
        .select({ listingId: savedListingsTable.listingId, cnt: count() })
        .from(savedListingsTable)
        .where(inArray(savedListingsTable.listingId, listingIds))
        .groupBy(savedListingsTable.listingId)
    : [];
  const savedCountMap = new Map(savedCounts.map(r => [r.listingId, Number(r.cnt)]));

  const listingsWithSaved = listings.map(l => ({
    id: l.id,
    title: l.title,
    status: l.status,
    publishedAt: l.publishedAt,
    views: l.views ?? 0,
    savedCount: savedCountMap.get(l.id) ?? 0,
  }));

  // Query payments for this user this month
  const payments = await db
    .select({
      id: paymentsTable.id,
      type: paymentsTable.type,
      amount: paymentsTable.amount,
      status: paymentsTable.status,
      createdAt: paymentsTable.createdAt,
    })
    .from(paymentsTable)
    .where(and(
      eq(paymentsTable.userId, dealer.userId),
      gte(paymentsTable.createdAt, firstDay),
      lt(paymentsTable.createdAt, firstDayNext),
    ))
    .orderBy(desc(paymentsTable.createdAt));

  const totalPaid = payments
    .filter(p => p.status === "completed")
    .reduce((sum, p) => sum + p.amount, 0);

  // Count new leads (conversations started this month for dealer's listings)
  const [{ newLeads }] = await db
    .select({ newLeads: count() })
    .from(conversationsTable)
    .where(and(
      eq(conversationsTable.sellerId, dealer.userId),
      gte(conversationsTable.createdAt, firstDay),
      lt(conversationsTable.createdAt, firstDayNext),
    ));

  const activeListings = listingsWithSaved.filter(l => l.status === "live").length;

  res.json({
    period,
    dealerName: dealer.name,
    listings: listingsWithSaved,
    payments,
    totalPaid,
    totalListings: listingsWithSaved.length,
    activeListings,
    newLeads: Number(newLeads),
  });
});

// ── Dealer Leads (callback requests) ─────────────────────────────────────────

// POST /dealers/:dealerId/leads — create a lead (public, rate-limited)
router.post("/dealers/:dealerId/leads", leadRateLimit, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealer id" }); return; }

  const [dealer] = await db
    .select({ id: dealersTable.id, userId: dealersTable.userId, name: dealersTable.name, status: dealersTable.status })
    .from(dealersTable)
    .where(eq(dealersTable.id, dealerId))
    .limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (dealer.status !== "approved") { res.status(400).json({ error: "Dealer not available" }); return; }

  const { name, phone, email, message, vehicleInterest, preferredTime } = req.body;
  if (!name || typeof name !== "string" || !name.trim()) { res.status(400).json({ error: "name is required" }); return; }
  if (!phone || typeof phone !== "string" || !phone.trim()) { res.status(400).json({ error: "phone is required" }); return; }

  const [lead] = await db
    .insert(dealerLeadsTable)
    .values({
      dealerId,
      name: name.trim(),
      phone: phone.trim(),
      email: typeof email === "string" && email.trim() ? email.trim() : null,
      message: typeof message === "string" && message.trim() ? message.trim() : null,
      vehicleInterest: typeof vehicleInterest === "string" && vehicleInterest.trim() ? vehicleInterest.trim() : null,
      preferredTime: typeof preferredTime === "string" && preferredTime.trim() ? preferredTime.trim() : null,
      status: "new",
    })
    .returning();

  // Notify dealer owner
  createNotification({
    userId: dealer.userId,
    type:   "listing_approved",
    title:  `📞 Nouveau lead : ${name.trim()}`,
    body:   `${name.trim()} - ${phone.trim()} souhaite être rappelé.`,
    url:    `/dashboard?section=leads`,
  }).catch(() => {});

  res.status(201).json(lead);
});

// GET /dealers/:dealerId/leads — list leads (dealer owner only)
router.get("/dealers/:dealerId/leads", requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealer id" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db
    .select({ id: dealersTable.id, userId: dealersTable.userId })
    .from(dealersTable)
    .where(eq(dealersTable.id, dealerId))
    .limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["leads"]))) { res.status(403).json({ error: "Forbidden" }); return; }

  const leads = await db
    .select()
    .from(dealerLeadsTable)
    .where(eq(dealerLeadsTable.dealerId, dealerId))
    .orderBy(desc(dealerLeadsTable.createdAt));

  res.json(leads);
});

// PATCH /dealers/:dealerId/leads/:leadId — update status (dealer owner only)
router.patch("/dealers/:dealerId/leads/:leadId", requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  const leadId   = parseInt(String(Array.isArray(req.params.leadId)   ? req.params.leadId[0]   : req.params.leadId),   10);
  if (isNaN(dealerId) || isNaN(leadId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db
    .select({ id: dealersTable.id, userId: dealersTable.userId })
    .from(dealersTable)
    .where(eq(dealersTable.id, dealerId))
    .limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, ["leads"]))) { res.status(403).json({ error: "Forbidden" }); return; }

  const { status } = req.body;
  const validStatuses = ["new", "contacted", "converted", "lost"] as const;
  if (!status || !validStatuses.includes(status)) {
    res.status(400).json({ error: `status must be one of: ${validStatuses.join(", ")}` });
    return;
  }

  const [updated] = await db
    .update(dealerLeadsTable)
    .set({ status })
    .where(and(eq(dealerLeadsTable.id, leadId), eq(dealerLeadsTable.dealerId, dealerId)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Lead not found" }); return; }
  res.json(updated);
});


// POST /dealers/:dealerId/conversations/:convId/propose-booking — dealership proposes a meeting to the buyer
router.post('/dealers/:dealerId/conversations/:convId/propose-booking', requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const convId = parseInt(String(req.params.convId), 10);
  if (isNaN(dealerId) || isNaN(convId)) { res.status(400).json({ error: 'Invalid id' }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: 'Dealer not found' }); return; }
  if (user.role !== 'admin' && !(await hasDealerSection(user.id, dealer, ['leads']))) {
    res.status(403).json({ error: 'Forbidden' }); return;
  }
  const conv = await loadDealerConversation(dealerId, convId);
  if (!conv) { res.status(404).json({ error: 'Conversation not found' }); return; }

  const { scheduledAt, note } = req.body as { scheduledAt?: string; note?: string };
  if (!scheduledAt || typeof scheduledAt !== 'string') { res.status(400).json({ error: 'scheduledAt requis' }); return; }
  const when = new Date(scheduledAt);
  if (isNaN(when.getTime())) { res.status(400).json({ error: 'Date invalide' }); return; }
  if (when.getTime() < Date.now()) { res.status(400).json({ error: 'La date du rendez-vous doit être dans le futur' }); return; }
  if (note !== undefined && (typeof note !== 'string' || note.length > 500)) { res.status(400).json({ error: 'note invalide (500 caractères max)' }); return; }

  const [booking] = await db.insert(bookingsTable).values({
    listingId: conv.listingId ?? null,
    dealerId,
    buyerId: conv.buyerId,
    sellerId: conv.sellerId,
    scheduledAt: when,
    note: note?.trim() || null,
    status: 'pending',
    proposedBy: conv.sellerId, // proposed by the dealership side — the buyer confirms
  }).returning();

  const dateStr = when.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' });

  // Announce the proposal inside the conversation, in the dealership's voice
  const msgBody = `📅 Rendez-vous proposé : ${dateStr}${note?.trim() ? ` — ${note.trim()}` : ''}\nConfirmez-le depuis Mon compte → Rendez-vous.`;
  await db.insert(messagesTable).values({ conversationId: convId, senderId: conv.sellerId, body: msgBody });
  await db.update(conversationsTable).set({ lastMessageAt: new Date() }).where(eq(conversationsTable.id, convId));

  // Notify the buyer (in-app + push)
  const notifTitle = '📅 Proposition de rendez-vous';
  const notifBody = `${dealer.name} vous propose un rendez-vous le ${dateStr}. Confirmez-le dans votre espace.`;
  await createNotification({ userId: conv.buyerId, type: 'booking_request', title: notifTitle, body: notifBody, url: '/account?tab=rendez-vous' });
  ;(async () => {
    try {
      const [buyer] = await db.select({ notificationPrefs: usersTable.notificationPrefs })
        .from(usersTable).where(eq(usersTable.id, conv.buyerId)).limit(1);
      const prefs = parseNotifPrefs(buyer?.notificationPrefs);
      if (!prefs.messages) return;
      await sendPushToUser(conv.buyerId, { title: notifTitle, body: notifBody, url: '/account?tab=rendez-vous' }).catch(() => {});
    } catch { /* non-critical */ }
  })();

  res.status(201).json(booking);
});

// ── Staff tasks — owner/manager assign tasks to individual staff members ─────

/** Resolve requester's management rights on a dealer: 'owner' | 'manager' | 'staff' | null. */
async function getTaskRole(userId: number, dealer: any): Promise<'owner' | 'manager' | 'staff' | null> {
  if (dealer.userId === userId) return 'owner';
  const [row] = await db.select({ role: dealerStaffTable.role }).from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealer.id), eq(dealerStaffTable.userId, userId))).limit(1);
  if (!row) return null;
  if (row.role === 'owner') return 'owner';
  if (row.role === 'manager') return 'manager';
  return 'staff';
}

// GET /dealers/:id/tasks — owner/manager: all tasks (optionally ?assigneeId=); staff: own tasks only
router.get("/dealers/:dealerId/tasks", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const role = user.role === 'admin' ? 'owner' : await getTaskRole(user.id, dealer);
  if (!role) { res.status(403).json({ error: "Forbidden" }); return; }

  const conds = [eq(dealerTasksTable.dealerId, dealerId)];
  if (role === 'staff') {
    conds.push(eq(dealerTasksTable.assigneeId, user.id));
  } else if (req.query.assigneeId) {
    const aid = parseInt(String(req.query.assigneeId), 10);
    if (!isNaN(aid)) conds.push(eq(dealerTasksTable.assigneeId, aid));
  }
  const rows = await db.select({
      id: dealerTasksTable.id, dealerId: dealerTasksTable.dealerId, assigneeId: dealerTasksTable.assigneeId,
      createdBy: dealerTasksTable.createdBy, title: dealerTasksTable.title, description: dealerTasksTable.description,
      status: dealerTasksTable.status, dueDate: dealerTasksTable.dueDate, createdAt: dealerTasksTable.createdAt,
      completedAt: dealerTasksTable.completedAt, assigneeName: usersTable.name, assigneePhone: usersTable.phone,
    })
    .from(dealerTasksTable)
    .leftJoin(usersTable, eq(dealerTasksTable.assigneeId, usersTable.id))
    .where(and(...conds))
    .orderBy(asc(dealerTasksTable.status), desc(dealerTasksTable.createdAt));
  res.json(rows);
});

// POST /dealers/:id/tasks — owner/manager only; assignee must be a staff member of the dealer
router.post("/dealers/:dealerId/tasks", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const role = user.role === 'admin' ? 'owner' : await getTaskRole(user.id, dealer);
  if (role !== 'owner' && role !== 'manager') { res.status(403).json({ error: "Forbidden" }); return; }

  const { assigneeId, title, description, dueDate } = req.body as { assigneeId?: number; title?: string; description?: string; dueDate?: string };
  if (!Number.isInteger(assigneeId) || (assigneeId as number) <= 0) { res.status(400).json({ error: "assigneeId invalide" }); return; }
  const aid = assigneeId as number;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 300) { res.status(400).json({ error: "title requis (300 caractères max)" }); return; }
  if (description !== undefined && (typeof description !== 'string' || description.length > 2000)) { res.status(400).json({ error: "description invalide (2000 caractères max)" }); return; }

  // Assignee must belong to this dealership (staff row or the owner)
  const [staffRow] = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable)
    .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, aid))).limit(1);
  if (!staffRow && dealer.userId !== aid) { res.status(400).json({ error: "Cette personne ne fait pas partie de l'équipe" }); return; }

  let due: Date | null = null;
  if (dueDate !== undefined && dueDate !== null && dueDate !== '') {
    if (typeof dueDate !== 'string') { res.status(400).json({ error: "dueDate invalide" }); return; }
    const d = new Date(dueDate);
    if (isNaN(d.getTime())) { res.status(400).json({ error: "dueDate invalide" }); return; }
    due = d;
  }

  const [task] = await db.insert(dealerTasksTable).values({
    dealerId, assigneeId: aid, createdBy: user.id,
    title: String(title).trim(),
    description: description ? String(description).trim() : null,
    dueDate: due,
  }).returning();

  // Notify the assignee
  try {
    await createNotification({
      userId: aid, type: 'system' as any, title: 'Nouvelle tâche assignée',
      body: `${dealer.name} : ${task.title}`, url: `/dealer/dashboard?section=dashboard`,
    });
  } catch {}

  res.status(201).json(task);
});

// PATCH /dealers/:id/tasks/:taskId — assignee can mark done/reopen; owner/manager can edit everything
router.patch("/dealers/:dealerId/tasks/:taskId", requireAuth, async (req, res): Promise<void> => {
  const rawD = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawT = Array.isArray(req.params.taskId) ? req.params.taskId[0] : req.params.taskId;
  const dealerId = parseInt(rawD, 10); const taskId = parseInt(rawT, 10);
  if (isNaN(dealerId) || isNaN(taskId)) { res.status(400).json({ error: "Invalid params" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const [task] = await db.select().from(dealerTasksTable)
    .where(and(eq(dealerTasksTable.id, taskId), eq(dealerTasksTable.dealerId, dealerId))).limit(1);
  if (!task) { res.status(404).json({ error: "Task not found" }); return; }

  const role = user.role === 'admin' ? 'owner' : await getTaskRole(user.id, dealer);
  const isManagerial = role === 'owner' || role === 'manager';
  const isAssignee = task.assigneeId === user.id;
  if (!isManagerial && !isAssignee) { res.status(403).json({ error: "Forbidden" }); return; }

  const { status, title, description, dueDate } = req.body as { status?: string; title?: string; description?: string | null; dueDate?: string | null };
  const patch: Record<string, any> = {};
  if (status !== undefined) {
    if (status !== 'open' && status !== 'done') { res.status(400).json({ error: "status must be 'open' or 'done'" }); return; }
    patch.status = status;
    patch.completedAt = status === 'done' ? new Date() : null;
  }
  if (isManagerial) {
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.trim().length > 300) { res.status(400).json({ error: "title invalide (300 caractères max)" }); return; }
      patch.title = title.trim();
    }
    if (description !== undefined) {
      if (description !== null && (typeof description !== 'string' || description.length > 2000)) { res.status(400).json({ error: "description invalide (2000 caractères max)" }); return; }
      patch.description = description ? description.trim() : null;
    }
    if (dueDate !== undefined) {
      if (dueDate === null || dueDate === '') patch.dueDate = null;
      else {
        if (typeof dueDate !== 'string') { res.status(400).json({ error: "dueDate invalide" }); return; }
        const d = new Date(dueDate);
        if (isNaN(d.getTime())) { res.status(400).json({ error: "dueDate invalide" }); return; }
        patch.dueDate = d;
      }
    }
  } else if (title !== undefined || description !== undefined || dueDate !== undefined) {
    res.status(403).json({ error: "Seul le statut peut être modifié par l'assigné" }); return;
  }
  if (Object.keys(patch).length === 0) { res.status(400).json({ error: "Nothing to update" }); return; }

  const [updated] = await db.update(dealerTasksTable).set(patch)
    .where(eq(dealerTasksTable.id, taskId)).returning();
  res.json(updated);
});

// DELETE /dealers/:id/tasks/:taskId — owner/manager only
router.delete("/dealers/:dealerId/tasks/:taskId", requireAuth, async (req, res): Promise<void> => {
  const rawD = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawT = Array.isArray(req.params.taskId) ? req.params.taskId[0] : req.params.taskId;
  const dealerId = parseInt(rawD, 10); const taskId = parseInt(rawT, 10);
  if (isNaN(dealerId) || isNaN(taskId)) { res.status(400).json({ error: "Invalid params" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  const role = user.role === 'admin' ? 'owner' : await getTaskRole(user.id, dealer);
  if (role !== 'owner' && role !== 'manager') { res.status(403).json({ error: "Forbidden" }); return; }
  const [deleted] = await db.delete(dealerTasksTable)
    .where(and(eq(dealerTasksTable.id, taskId), eq(dealerTasksTable.dealerId, dealerId))).returning();
  if (!deleted) { res.status(404).json({ error: "Task not found" }); return; }
  res.json({ ok: true });
});

// ── Blocked slots (dealer blocks dates from client bookings) ─────────────────

// GET /dealers/:dealerId/availability?month=YYYY-MM[&branchId=xxx] — public, buyer-facing
// Returns {blocks, openingHours, blockOutsideHours} for the given dealer/branch without exposing internal reason.
router.get("/dealers/:dealerId/availability", async (req, res): Promise<void> => {
  const dealerId = parseInt(req.params.dealerId as string, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealer id" }); return; }
  const month    = typeof req.query.month    === 'string' ? req.query.month    : null;
  const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : null;

  const [dealer] = await db.select({
    openingHours:   dealersTable.openingHours,
    displayOptions: dealersTable.displayOptions,
    branches:       dealersTable.branches,
  }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }

  const allBlocks = await db.select({
    date:      dealerBlockedSlotsTable.date,
    startTime: dealerBlockedSlotsTable.startTime,
    endTime:   dealerBlockedSlotsTable.endTime,
    branchId:  dealerBlockedSlotsTable.branchId,
  }).from(dealerBlockedSlotsTable).where(
    month
      ? and(eq(dealerBlockedSlotsTable.dealerId, dealerId), sql`${dealerBlockedSlotsTable.date} LIKE ${month + '-%'}`)
      : eq(dealerBlockedSlotsTable.dealerId, dealerId)
  );

  // Keep only blocks relevant to the requested branch (or main dealer = null branchId)
  const blocks = allBlocks.filter(b => !b.branchId || !branchId || b.branchId === branchId);

  // Resolve opening hours and blockOutsideHours for the requested location
  let openingHours = dealer.openingHours ?? null;
  let blockOutsideHours = false;
  try { blockOutsideHours = JSON.parse(dealer.displayOptions ?? '{}').blockOutsideHours === true; } catch {}

  if (branchId && dealer.branches) {
    try {
      const brs: Array<{ id: string; openingHours?: string; blockOutsideHours?: boolean }> = JSON.parse(dealer.branches);
      const br = brs.find(b => b.id === branchId);
      if (br) {
        if (br.openingHours) openingHours = br.openingHours;
        blockOutsideHours = !!br.blockOutsideHours;
      }
    } catch {}
  }

  res.json({ blocks, openingHours, blockOutsideHours });
});

// GET /dealers/:id/blocked-slots?month=YYYY-MM  (or no month = all future)
router.get("/dealers/:dealerId/blocked-slots", requireAuth, async (req, res): Promise<void> => {
  const rawDid = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(rawDid, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealer id" }); return; }
  const user = (req as AuthenticatedRequest).user;
  // Must be a staff member or admin
  const [dealer] = await db.select({ id: dealersTable.id, userId: dealersTable.userId }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (user.role !== 'admin') {
    const staffRow = await db.select({ id: dealerStaffTable.id }).from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id))).limit(1);
    if (!staffRow.length && dealer.userId !== user.id) { res.status(403).json({ error: "Forbidden" }); return; }
  }
  const month = typeof req.query.month === 'string' ? req.query.month : null; // 'YYYY-MM'
  let rows;
  if (month) {
    rows = await db.select().from(dealerBlockedSlotsTable)
      .where(and(eq(dealerBlockedSlotsTable.dealerId, dealerId), sql`${dealerBlockedSlotsTable.date} LIKE ${month + '-%'}`));
  } else {
    rows = await db.select().from(dealerBlockedSlotsTable).where(eq(dealerBlockedSlotsTable.dealerId, dealerId));
  }
  res.json(rows);
});

// POST /dealers/:id/blocked-slots  { date: 'YYYY-MM-DD', branchId?, reason? }
router.post("/dealers/:dealerId/blocked-slots", requireAuth, async (req, res): Promise<void> => {
  const rawDid2 = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(rawDid2, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealer id" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select({ id: dealersTable.id, userId: dealersTable.userId }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (user.role !== 'admin') {
    const staffRow = await db.select({ id: dealerStaffTable.id, role: dealerStaffTable.role }).from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id))).limit(1);
    const isOwner = dealer.userId === user.id;
    if (!isOwner && (!staffRow.length || !['owner','manager','admin'].includes(staffRow[0].role))) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
  }
  const { date, branchId, reason, startTime, endTime } = req.body as {
    date: string; branchId?: string; reason?: string; startTime?: string; endTime?: string;
  };
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { res.status(400).json({ error: "date must be YYYY-MM-DD" }); return; }
  const isSlot = startTime != null || endTime != null;
  if (isSlot) {
    if (!startTime || !endTime) { res.status(400).json({ error: "startTime and endTime are both required for a time slot" }); return; }
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      res.status(400).json({ error: "startTime and endTime must be HH:MM" }); return;
    }
    if (startTime >= endTime) { res.status(400).json({ error: "startTime must be before endTime" }); return; }
  } else {
    // Full-day block — prevent duplicate full-day blocks for same dealer+branch+date
    const existing = await db.select({ id: dealerBlockedSlotsTable.id }).from(dealerBlockedSlotsTable)
      .where(and(
        eq(dealerBlockedSlotsTable.dealerId, dealerId),
        eq(dealerBlockedSlotsTable.date, date),
        branchId ? eq(dealerBlockedSlotsTable.branchId, branchId) : sql`${dealerBlockedSlotsTable.branchId} IS NULL`,
        sql`${dealerBlockedSlotsTable.startTime} IS NULL`,
      )).limit(1);
    if (existing.length) {
      const [updated] = await db.update(dealerBlockedSlotsTable)
        .set({ reason: reason?.trim().slice(0, 200) ?? null })
        .where(eq(dealerBlockedSlotsTable.id, existing[0].id))
        .returning();
      res.json(updated); return;
    }
  }
  const [created] = await db.insert(dealerBlockedSlotsTable).values({
    dealerId,
    branchId: branchId ?? null,
    date,
    startTime: startTime ?? null,
    endTime:   endTime ?? null,
    reason: reason?.trim().slice(0, 200) ?? null,
  }).returning();
  res.status(201).json(created);
});

// DELETE /dealers/:id/blocked-slots/:slotId
router.delete("/dealers/:dealerId/blocked-slots/:slotId", requireAuth, async (req, res): Promise<void> => {
  const rawDid3 = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const rawSid  = Array.isArray(req.params.slotId)   ? req.params.slotId[0]   : req.params.slotId;
  const dealerId = parseInt(rawDid3, 10);
  const slotId   = parseInt(rawSid, 10);
  if (isNaN(dealerId) || isNaN(slotId)) { res.status(400).json({ error: "Invalid params" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select({ id: dealersTable.id, userId: dealersTable.userId }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (user.role !== 'admin') {
    const staffRow = await db.select({ id: dealerStaffTable.id, role: dealerStaffTable.role }).from(dealerStaffTable)
      .where(and(eq(dealerStaffTable.dealerId, dealerId), eq(dealerStaffTable.userId, user.id))).limit(1);
    const isOwner = dealer.userId === user.id;
    if (!isOwner && (!staffRow.length || !['owner','manager','admin'].includes(staffRow[0].role))) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
  }
  const [deleted] = await db.delete(dealerBlockedSlotsTable)
    .where(and(eq(dealerBlockedSlotsTable.id, slotId), eq(dealerBlockedSlotsTable.dealerId, dealerId))).returning();
  if (!deleted) { res.status(404).json({ error: "Slot not found" }); return; }
  res.json({ ok: true });
});



// ═══════════════════════════════════════════════════════════════════════════
// ── ACCOUNTS PANEL (operational ledger) & FINANCIALS/REPORTING ─────────────
// ═══════════════════════════════════════════════════════════════════════════

const EXPENSE_CATEGORIES = ["vehicles","parts","paint","servicing","rent","cleaning","paper","wages","commissions","fournisseurs","other"] as const;
const VAT_RATE = 18; // % — TVA Côte d'Ivoire

/** Resolve dealer + enforce section permission. Returns dealer row or null (response already sent). */
async function loadDealerForSection(req: any, res: any, sections: string[]): Promise<{ id: number; userId: number } | null> {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealer id" }); return null; }
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db
    .select({ id: dealersTable.id, userId: dealersTable.userId })
    .from(dealersTable)
    .where(eq(dealersTable.id, dealerId))
    .limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return null; }
  if (user.role !== "admin" && !(await hasDealerSection(user.id, dealer, sections))) { res.status(403).json({ error: "Forbidden" }); return null; }
  return dealer;
}

function isValidIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Parses ?startDate/?endDate. Sends a 400 and returns null when values are invalid or reversed. */
function parseDateRange(req: any, res: any): { start: string | null; end: string | null } | null {
  const norm = (v: any): string | null | false => {
    const sVal = typeof v === "string" ? v : Array.isArray(v) ? v[0] : null;
    if (!sVal) return null;
    return isValidIsoDate(sVal) ? sVal : false;
  };
  const start = norm(req.query.startDate);
  const end   = norm(req.query.endDate);
  if (start === false || end === false) { res.status(400).json({ error: "Invalid date (YYYY-MM-DD)" }); return null; }
  if (start && end && start > end) { res.status(400).json({ error: "startDate must be before endDate" }); return null; }
  return { start, end };
}

type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Append an immutable audit-trail entry for the accounting section.
 * Runs on the given transaction so the financial mutation and its audit entry
 * commit (or roll back) together — a mutation can never commit unlogged.
 */
async function logFinanceAudit(tx: DbOrTx, dealerId: number, actor: { id: number; name?: string | null; phone?: string | null }, action: string, entity: string, entityId: number | null, details: string): Promise<void> {
  await tx.insert(dealerFinanceAuditTable).values({
    dealerId,
    actorUserId: actor.id,
    actorName: actor.name || actor.phone || `Utilisateur #${actor.id}`,
    action,
    entity,
    entityId,
    details: details.slice(0, 1000),
  });
}

// GET /dealers/:dealerId/accounting/expenses?startDate&endDate&category
router.get("/dealers/:dealerId/accounting/expenses", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  const cat = typeof req.query.category === "string" && (EXPENSE_CATEGORIES as readonly string[]).includes(req.query.category) ? req.query.category : null;
  const conds = [eq(dealerExpensesTable.dealerId, dealer.id)];
  if (start) conds.push(gte(dealerExpensesTable.date, start));
  if (end)   conds.push(lte(dealerExpensesTable.date, end));
  if (cat)   conds.push(eq(dealerExpensesTable.category, cat));
  const rows = await db.select().from(dealerExpensesTable).where(and(...conds)).orderBy(desc(dealerExpensesTable.date), desc(dealerExpensesTable.id));
  res.json(rows);
});

// POST /dealers/:dealerId/accounting/expenses
router.post("/dealers/:dealerId/accounting/expenses", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const { category, label, amount, date, note, receiptUrl } = req.body ?? {};
  let receiptVal: string | null | undefined = undefined;
  if (receiptUrl !== undefined) {
    if (receiptUrl === null || receiptUrl === "") receiptVal = null;
    else if (typeof receiptUrl === "string" && (receiptUrl.startsWith("/api/storage/") || receiptUrl.startsWith("https://"))) receiptVal = receiptUrl.slice(0, 500);
    else { res.status(400).json({ error: "Invalid receiptUrl" }); return; }
  }
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) { res.status(400).json({ error: "Invalid category" }); return; }
  if (category === "fournisseurs") { res.status(400).json({ error: "La catégorie Factures fournisseurs est réservée aux factures payées via la Facturation" }); return; }
  if (!label || typeof label !== "string" || !label.trim()) { res.status(400).json({ error: "label is required" }); return; }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid amount" }); return; }
  if (typeof date !== "string" || !isValidIsoDate(date)) { res.status(400).json({ error: "Invalid date (YYYY-MM-DD)" }); return; }
  // Optional per-vehicle attribution: expense tied to a stock-ledger row of the SAME dealer
  let stockVal: number | null = null;
  const { stockId } = req.body ?? {};
  if (stockId !== undefined && stockId !== null && stockId !== "") {
    const sid = Number(stockId);
    if (!Number.isInteger(sid) || sid <= 0) { res.status(400).json({ error: "Invalid stockId" }); return; }
    const [stk] = await db.select({ id: dealerStockTable.id }).from(dealerStockTable)
      .where(and(eq(dealerStockTable.id, sid), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
    if (!stk) { res.status(400).json({ error: "Ce véhicule n'est pas dans votre stock" }); return; }
    stockVal = sid;
  }
  const user = (req as AuthenticatedRequest).user;
  const row = await db.transaction(async (tx) => {
  const [inserted] = await tx.insert(dealerExpensesTable).values({
    dealerId: dealer.id,
    category,
    label: label.trim().slice(0, 200),
    amount: Math.round(amt),
    date,
    note: typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null,
    receiptUrl: receiptVal ?? null,
    stockId: stockVal,
    createdBy: user.id,
  }).returning();
  await logFinanceAudit(tx, dealer.id, user, "created", "expense", inserted.id,
    `Dépense créée : ${inserted.label} — ${inserted.amount} XOF (${inserted.category}, ${inserted.date})`);
  return inserted;
  });
  res.status(201).json(row);
});

// PATCH /dealers/:dealerId/accounting/expenses/:expenseId
router.patch("/dealers/:dealerId/accounting/expenses/:expenseId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const expenseId = parseInt(String(req.params.expenseId), 10);
  if (isNaN(expenseId)) { res.status(400).json({ error: "Invalid expense id" }); return; }
  const patch: Record<string, unknown> = {};
  const { category, label, amount, date, note, receiptUrl, stockId } = req.body ?? {};
  let receiptVal: string | null | undefined = undefined;
  if (receiptUrl !== undefined) {
    if (receiptUrl === null || receiptUrl === "") receiptVal = null;
    else if (typeof receiptUrl === "string" && (receiptUrl.startsWith("/api/storage/") || receiptUrl.startsWith("https://"))) receiptVal = receiptUrl.slice(0, 500);
    else { res.status(400).json({ error: "Invalid receiptUrl" }); return; }
  }
  if (receiptVal !== undefined) patch.receiptUrl = receiptVal;
  if (category !== undefined) {
    if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) { res.status(400).json({ error: "Invalid category" }); return; }
    if (category === "fournisseurs") { res.status(400).json({ error: "La catégorie Factures fournisseurs est réservée aux factures payées via la Facturation" }); return; }
    patch.category = category;
  }
  if (label !== undefined) {
    if (typeof label !== "string" || !label.trim()) { res.status(400).json({ error: "Invalid label" }); return; }
    patch.label = label.trim().slice(0, 200);
  }
  if (amount !== undefined) {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid amount" }); return; }
    patch.amount = Math.round(amt);
  }
  if (date !== undefined) {
    if (typeof date !== "string" || !isValidIsoDate(date)) { res.status(400).json({ error: "Invalid date" }); return; }
    patch.date = date;
  }
  if (note !== undefined) patch.note = typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;
  if (stockId !== undefined) {
    if (stockId === null || stockId === "") patch.stockId = null;
    else {
      const sid = Number(stockId);
      if (!Number.isInteger(sid) || sid <= 0) { res.status(400).json({ error: "Invalid stockId" }); return; }
      const [stk] = await db.select({ id: dealerStockTable.id }).from(dealerStockTable)
        .where(and(eq(dealerStockTable.id, sid), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
      if (!stk) { res.status(400).json({ error: "Ce véhicule n'est pas dans votre stock" }); return; }
      patch.stockId = sid;
    }
  }
  if (!Object.keys(patch).length) { res.status(400).json({ error: "Nothing to update" }); return; }
  const user2 = (req as AuthenticatedRequest).user;
  const row = await db.transaction(async (tx) => {
  const [before] = await tx.select().from(dealerExpensesTable)
    .where(and(eq(dealerExpensesTable.id, expenseId), eq(dealerExpensesTable.dealerId, dealer.id))).limit(1);
  if (!before) return null;
  if (before.invoiceId != null) return "locked" as const;
  const [row] = await tx.update(dealerExpensesTable).set(patch)
    .where(and(eq(dealerExpensesTable.id, expenseId), eq(dealerExpensesTable.dealerId, dealer.id)))
    .returning();
  if (!row) return null;
  const changes: string[] = [];
  {
    if (patch.label !== undefined && before.label !== row.label) changes.push(`libellé « ${before.label} » → « ${row.label} »`);
    if (patch.amount !== undefined && before.amount !== row.amount) changes.push(`montant ${before.amount} → ${row.amount} XOF`);
    if (patch.category !== undefined && before.category !== row.category) changes.push(`catégorie ${before.category} → ${row.category}`);
    if (patch.date !== undefined && before.date !== row.date) changes.push(`date ${before.date} → ${row.date}`);
    if (patch.note !== undefined && (before.note ?? "") !== (row.note ?? "")) changes.push("note modifiée");
    if (patch.receiptUrl !== undefined && (before.receiptUrl ?? "") !== (row.receiptUrl ?? "")) changes.push(row.receiptUrl ? "reçu joint" : "reçu retiré");
    if (patch.stockId !== undefined && (before.stockId ?? null) !== (row.stockId ?? null)) changes.push(row.stockId != null ? `attribuée au véhicule stock #${row.stockId}` : "attribution véhicule retirée");
  }
  await logFinanceAudit(tx, dealer.id, user2, "updated", "expense", row.id,
    `Dépense modifiée : ${row.label}${changes.length ? " — " + changes.join(", ") : ""}`);
  return row;
  });
  if (row === "locked") { res.status(409).json({ error: "Cette dépense est gérée via la Facturation (facture fournisseur payée)" }); return; }
  if (!row) { res.status(404).json({ error: "Expense not found" }); return; }
  res.json(row);
});

// DELETE /dealers/:dealerId/accounting/expenses/:expenseId
router.delete("/dealers/:dealerId/accounting/expenses/:expenseId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const expenseId = parseInt(String(req.params.expenseId), 10);
  if (isNaN(expenseId)) { res.status(400).json({ error: "Invalid expense id" }); return; }
  const user3 = (req as AuthenticatedRequest).user;
  const row = await db.transaction(async (tx) => {
    const [beforeDel] = await tx.select({ invoiceId: dealerExpensesTable.invoiceId }).from(dealerExpensesTable)
      .where(and(eq(dealerExpensesTable.id, expenseId), eq(dealerExpensesTable.dealerId, dealer.id))).limit(1);
    if (!beforeDel) return null;
    if (beforeDel.invoiceId != null) return "locked" as const;
    const [deleted] = await tx.delete(dealerExpensesTable)
      .where(and(eq(dealerExpensesTable.id, expenseId), eq(dealerExpensesTable.dealerId, dealer.id)))
      .returning();
    if (!deleted) return null;
    await logFinanceAudit(tx, dealer.id, user3, "deleted", "expense", deleted.id,
      `Dépense supprimée : ${deleted.label} — ${deleted.amount} XOF (${deleted.category}, ${deleted.date})`);
    return deleted;
  });
  if (row === "locked") { res.status(409).json({ error: "Cette dépense est gérée via la Facturation (facture fournisseur payée)" }); return; }
  if (!row) { res.status(404).json({ error: "Expense not found" }); return; }
  res.json({ ok: true });
});

// GET /dealers/:dealerId/accounting/sales?startDate&endDate
// Income side of the ledger: vehicles marked as sold by the dealer.
router.get("/dealers/:dealerId/accounting/sales", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  // A cancelled listing sale reverts the listing's status, but the sale line must
  // stay in the ledger (struck through) — hence the OR on the cancellation marker.
  const conds = [
    eq(listingsTable.dealerId, dealer.id),
    or(eq(listingsTable.status, "sold" as const), isNotNull(listingsTable.saleCancelledAt))!,
  ];
  if (start) conds.push(gte(listingsTable.soldAt, new Date(`${start}T00:00:00Z`)));
  if (end)   conds.push(lte(listingsTable.soldAt, new Date(`${end}T23:59:59.999Z`)));
  const rows = await db
    .select({ id: listingsTable.id, title: listingsTable.title, model: listingsTable.model, vehicleType: listingsTable.vehicleType, price: sql<number>`COALESCE(${listingsTable.soldPrice}, ${listingsTable.price})`, askingPrice: listingsTable.price, soldPrice: listingsTable.soldPrice, soldAt: listingsTable.soldAt, cancelledAt: listingsTable.saleCancelledAt })
    .from(listingsTable)
    .where(and(...conds))
    .orderBy(desc(listingsTable.soldAt));
  // Manual (direct) sales entered from the Comptes page
  const mConds = [eq(dealerManualSalesTable.dealerId, dealer.id)];
  if (start) mConds.push(gte(dealerManualSalesTable.saleDate, start));
  if (end)   mConds.push(lte(dealerManualSalesTable.saleDate, end));
  const manual = await db.select().from(dealerManualSalesTable).where(and(...mConds)).orderBy(desc(dealerManualSalesTable.saleDate));
  // Corrections leave 'updated' entries in the immutable journal — surface the
  // latest one per sale so the UI can show a "corrigée" tag.
  const editEntries = await db.select({ entity: dealerFinanceAuditTable.entity, entityId: dealerFinanceAuditTable.entityId, actorName: dealerFinanceAuditTable.actorName, createdAt: dealerFinanceAuditTable.createdAt })
    .from(dealerFinanceAuditTable)
    .where(and(
      eq(dealerFinanceAuditTable.dealerId, dealer.id),
      eq(dealerFinanceAuditTable.action, "updated"),
      inArray(dealerFinanceAuditTable.entity, ["manualSale", "listingSale"]),
    ))
    .orderBy(desc(dealerFinanceAuditTable.createdAt));
  const lastEdit = new Map<string, { by: string | null; at: Date }>();
  for (const e of editEntries) {
    const key = `${e.entity === "listingSale" ? "listing" : "manual"}-${e.entityId}`;
    if (!lastEdit.has(key)) lastEdit.set(key, { by: e.actorName, at: e.createdAt });
  }
  const editInfo = (source: "listing" | "manual", id: number) => {
    const e = lastEdit.get(`${source}-${id}`);
    return { edited: !!e, editedBy: e?.by ?? null, editedAt: e?.at ?? null };
  };
  // Cancellation actor names (reason itself lives on the row as cancel_reason)
  const cancellerIds = [...new Set(manual.map(m => m.cancelledBy).filter((v): v is number => v != null))];
  const cancellerNames = new Map<number, string | null>();
  if (cancellerIds.length > 0) {
    const us = await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable).where(inArray(usersTable.id, cancellerIds));
    for (const u of us) cancellerNames.set(u.id, u.name);
  }
  // Latest signature request per sale (newest-first; covers all rows, no list cap)
  const sigRows = await db.select({ saleKind: saleSignatureRequestsTable.saleKind, saleId: saleSignatureRequestsTable.saleId, status: saleSignatureRequestsTable.status, docKind: saleSignatureRequestsTable.docKind, buyerName: saleSignatureRequestsTable.buyerName, createdAt: saleSignatureRequestsTable.createdAt, signedAt: saleSignatureRequestsTable.signedAt })
    .from(saleSignatureRequestsTable)
    .where(eq(saleSignatureRequestsTable.dealerId, dealer.id))
    .orderBy(desc(saleSignatureRequestsTable.createdAt));
  const lastSig = new Map<string, typeof sigRows[number]>();
  for (const r of sigRows) if (!lastSig.has(`${r.saleKind}-${r.saleId}`)) lastSig.set(`${r.saleKind}-${r.saleId}`, r);
  const sigInfo = (source: "listing" | "manual", id: number) => {
    const r = lastSig.get(`${source}-${id}`);
    if (!r || r.status === "cancelled") return {};
    const status = r.status === "pending" && Date.now() - new Date(r.createdAt).getTime() > SIGN_LINK_TTL_MS ? "expired" : r.status;
    return { sigStatus: status, sigDocKind: r.docKind, sigBuyerName: r.buyerName, sigCreatedAt: r.createdAt, sigSignedAt: r.signedAt };
  };
  // Consignment (dépôt-vente): commission/settlement live on the client-owned stock row
  const consignRows = await db.select({ id: dealerStockTable.id, listingId: dealerStockTable.listingId, clientName: dealerStockTable.clientName, saleCommission: dealerStockTable.saleCommission, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice, clientSettledAt: dealerStockTable.clientSettledAt, forecourtFeeWeekly: dealerStockTable.forecourtFeeWeekly, createdAt: dealerStockTable.createdAt, soldAt: dealerStockTable.soldAt, ownership: dealerStockTable.ownership })
    .from(dealerStockTable)
    .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.ownership, "client")));
  const feePaidRows = consignRows.length > 0
    ? await db.select({ stockId: dealerStockFeePaymentsTable.stockId, total: sum(dealerStockFeePaymentsTable.amount).mapWith(Number) })
        .from(dealerStockFeePaymentsTable)
        .where(and(eq(dealerStockFeePaymentsTable.dealerId, dealer.id), inArray(dealerStockFeePaymentsTable.stockId, consignRows.map(c => c.id))))
        .groupBy(dealerStockFeePaymentsTable.stockId)
    : [];
  const feePaidByStock = new Map(feePaidRows.map(r => [r.stockId, r.total ?? 0]));
  const consignByListing = new Map(consignRows.filter(r2 => r2.listingId != null).map(r2 => [r2.listingId as number, r2]));
  const consignByStock = new Map(consignRows.map(r2 => [r2.id, r2]));
  const consignInfo = (row: { id: number; source: "listing" } | { stockId: number | null; source: "manual" }) => {
    const c = row.source === "listing" ? consignByListing.get(row.id) : (row.stockId != null ? consignByStock.get(row.stockId) : undefined);
    if (!c) return {};
    const feePaid = feePaidByStock.get(c.id) ?? 0;
    const fee = computeFeeAccrual(c, feePaid);
    return { consignmentStockId: c.id, consignmentClient: c.clientName, consignmentCommission: c.saleCommission, consignmentDeclaredPrice: c.clientDeclaredPrice, consignmentSettledAt: c.clientSettledAt, consignmentFeeBalance: fee.balance };
  };
  const merged = [
    ...rows.map(r => ({ ...r, source: "listing" as const, buyerName: null as string | null, note: null as string | null, buyerIdType: null as string | null, buyerIdNumber: null as string | null, ...editInfo("listing", r.id), ...sigInfo("listing", r.id), ...consignInfo({ id: r.id, source: "listing" }) })),
    ...manual.map(m => ({
      id: m.id, title: m.vehicle, model: m.buyerName ?? "", vehicleType: "manual",
      price: m.amount, askingPrice: m.amount, soldPrice: m.amount,
      soldAt: m.saleDate, source: "manual" as const, buyerName: m.buyerName, note: m.note,
      buyerIdType: m.buyerIdType, buyerIdNumber: m.buyerIdNumber,
      conditionsText: m.conditionsText, warrantyText: m.warrantyText,
      vehicleColor: m.vehicleColor, vehicleMileage: m.vehicleMileage,
      amountTaxMode: m.amountTaxMode,
      cancelledAt: m.cancelledAt,
      cancelReason: m.cancelReason,
      cancelledByName: m.cancelledBy != null ? cancellerNames.get(m.cancelledBy) ?? null : null,
      ...editInfo("manual", m.id),
      ...sigInfo("manual", m.id),
      ...consignInfo({ stockId: m.stockId, source: "manual" }),
    })),
  ].sort((a, b) => String(b.soldAt ?? "").localeCompare(String(a.soldAt ?? "")));
  const [vr] = await db.select({ vatRate: dealersTable.vatRate }).from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
  res.json({ sales: merged, vatRate: vr?.vatRate ?? 18 });
});

// GET /dealers/:dealerId/accounting/settings — accounting settings (VAT rate)
router.get("/dealers/:dealerId/accounting/settings", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const [row] = await db.select({ vatRate: dealersTable.vatRate }).from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
  res.json({ vatRate: row?.vatRate ?? 18 });
});

// PUT /dealers/:dealerId/accounting/settings — update VAT rate (audit-logged)
router.put("/dealers/:dealerId/accounting/settings", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const rate = Number((req.body ?? {}).vatRate);
  if (!Number.isInteger(rate) || rate < 0 || rate > 50) { res.status(400).json({ error: "vatRate doit être un entier entre 0 et 50" }); return; }
  const user = (req as AuthenticatedRequest).user;
  await db.transaction(async (tx) => {
    await tx.update(dealersTable).set({ vatRate: rate }).where(eq(dealersTable.id, dealer.id));
    await logFinanceAudit(tx, dealer.id, user, "updated", "settings", dealer.id, `Taux de TVA modifié : ${rate}%`);
  });
  res.json({ vatRate: rate });
});

// POST /dealers/:dealerId/accounting/manual-sales — record a direct sale (no listing)
router.post("/dealers/:dealerId/accounting/manual-sales", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const { vehicle, buyerName, buyerIdType, buyerIdNumber, conditionsText, warrantyText, vehicleColor, vehicleMileage, amount, amountTaxMode, date, note, stockId, listingId, commissionAmount, clientDeclaredPrice } = req.body ?? {};
  // Depot-vente two-price model: the price ANNOUNCED to the client-owner can differ
  // from the real sale amount. The commission applies to the announced price; the
  // client payout = announced - commission; the dealer's true take = real - payout.
  const parseDeclared = (): number | null | "invalid" => {
    if (clientDeclaredPrice === undefined || clientDeclaredPrice === null || clientDeclaredPrice === "") return null;
    const d = Number(clientDeclaredPrice);
    if (!Number.isFinite(d) || d <= 0 || d > 10_000_000_000) return "invalid";
    return Math.round(d);
  };
  // Consignment (dépôt-vente): selling a client-owned vehicle requires the dealer's
  // commission so the ledger can carry the client payout (= sale amount − commission).
  const parseCommission = (baseAmount: number): number | null | "invalid" => {
    if (commissionAmount === undefined || commissionAmount === null || commissionAmount === "") return null;
    const c = Number(commissionAmount);
    if (!Number.isFinite(c) || c < 0 || c > baseAmount) return "invalid";
    return Math.round(c);
  };
  // Selling a vehicle that is currently listed: mark the listing sold (same as the
  // seller-side flow) so it lands in the ledger as a listing sale, with documents available.
  if (listingId !== undefined && listingId !== null && listingId !== "") {
    const lid = Number(listingId);
    if (!Number.isInteger(lid)) { res.status(400).json({ error: "Invalid listingId" }); return; }
    const [lst] = await db.select({ id: listingsTable.id, status: listingsTable.status, price: listingsTable.price })
      .from(listingsTable).where(and(eq(listingsTable.id, lid), eq(listingsTable.dealerId, dealer.id))).limit(1);
    if (!lst) { res.status(400).json({ error: "Cette annonce n'appartient pas à votre concession" }); return; }
    if (lst.status !== "live") { res.status(409).json({ error: "Seule une annonce en ligne peut être marquée vendue" }); return; }
    const amtL = Number(amount);
    if (amount !== undefined && amount !== null && amount !== "" && (!Number.isFinite(amtL) || amtL <= 0 || amtL > 10_000_000_000)) {
      res.status(400).json({ error: "Invalid amount" }); return;
    }
    // Married-up consignment vehicle? Commission is mandatory before the sale is recorded.
    const [marriedStock] = await db.select({ id: dealerStockTable.id, ownership: dealerStockTable.ownership, clientName: dealerStockTable.clientName, price: dealerStockTable.price })
      .from(dealerStockTable)
      .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.listingId, lid), ne(dealerStockTable.status, "sold"))).limit(1);
    let listingCommission: number | null = null;
    let listingDeclared: number | null = null;
    if (marriedStock?.ownership === "client") {
      // Effective sale amount: provided override, else the listing price used by markListingSold
      const saleAmt = Number.isFinite(amtL) && amtL > 0 ? Math.round(amtL) : lst.price;
      const d = parseDeclared();
      if (d === "invalid") { res.status(400).json({ error: "Prix annoncé au client invalide" }); return; }
      listingDeclared = d;
      const c = parseCommission(d ?? saleAmt);
      if (c === "invalid") { res.status(400).json({ error: "Commission invalide (entre 0 et le prix annoncé au client)" }); return; }
      if (c === null) { res.status(400).json({ error: "Ce véhicule appartient à un client (dépôt-vente) — indiquez la commission de la concession" }); return; }
      listingCommission = c;
    }
    const sold = await markListingSold(lid, (req as AuthenticatedRequest).user.id,
      Number.isFinite(amtL) && amtL > 0 ? Math.round(amtL) : undefined, {
      ...(marriedStock?.ownership === "client" && listingCommission != null
        ? { consignment: { stockId: marriedStock.id, commission: listingCommission, declaredPrice: listingDeclared, clientName: marriedStock.clientName } } : {}),
        bypassOwnerCheck: true,
        // Buyer captured in the sale form pre-fills the sale documents
        buyer: {
          name: typeof buyerName === "string" && buyerName.trim() ? buyerName.trim().slice(0, 200) : undefined,
          idType: typeof buyerIdType === "string" && buyerIdType.trim() ? buyerIdType.trim().slice(0, 50) : undefined,
          idNumber: typeof buyerIdNumber === "string" && buyerIdNumber.trim() ? buyerIdNumber.trim().slice(0, 100) : undefined,
        },
      });
    res.status(200).json({ soldListing: sold?.id ?? lid });
    return;
  }
  if (typeof vehicle !== "string" || !vehicle.trim()) { res.status(400).json({ error: "vehicle is required" }); return; }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid amount" }); return; }
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { res.status(400).json({ error: "Invalid date" }); return; }
  let stockVal: number | null = null;
  let manualCommission: number | null = null;
  let manualDeclared: number | null = null;
  let consignmentClient: string | null = null;
  if (stockId !== undefined && stockId !== null && stockId !== "") {
    const sid = Number(stockId);
    if (!Number.isInteger(sid)) { res.status(400).json({ error: "Invalid stockId" }); return; }
    const [st] = await db.select({ id: dealerStockTable.id, ownership: dealerStockTable.ownership, clientName: dealerStockTable.clientName, status: dealerStockTable.status }).from(dealerStockTable)
      .where(and(eq(dealerStockTable.id, sid), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
    if (!st) { res.status(400).json({ error: "Ce véhicule n'appartient pas à votre stock" }); return; }
    if (st.status === "sold") { res.status(409).json({ error: "Ce véhicule est déjà marqué vendu dans le stock" }); return; }
    stockVal = sid;
    if (st.ownership === "client") {
      const d = parseDeclared();
      if (d === "invalid") { res.status(400).json({ error: "Prix annoncé au client invalide" }); return; }
      manualDeclared = d;
      const c = parseCommission(d ?? Math.round(amt));
      if (c === "invalid") { res.status(400).json({ error: "Commission invalide (entre 0 et le prix annoncé au client)" }); return; }
      if (c === null) { res.status(400).json({ error: "Ce véhicule appartient à un client (dépôt-vente) — indiquez la commission de la concession" }); return; }
      manualCommission = c;
      consignmentClient = st.clientName;
    }
  }
  const user = (req as AuthenticatedRequest).user;
  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx.insert(dealerManualSalesTable).values({
      dealerId: dealer.id,
      vehicle: vehicle.trim().slice(0, 200),
      buyerName: typeof buyerName === "string" && buyerName.trim() ? buyerName.trim().slice(0, 200) : null,
      buyerIdType: typeof buyerIdType === "string" && buyerIdType.trim() ? buyerIdType.trim().slice(0, 50) : null,
      buyerIdNumber: typeof buyerIdNumber === "string" && buyerIdNumber.trim() ? buyerIdNumber.trim().slice(0, 100) : null,
      vehicleColor: typeof vehicleColor === "string" && vehicleColor.trim() ? vehicleColor.trim().slice(0, 50) : null,
      vehicleMileage: Number.isFinite(Number(vehicleMileage)) && Number(vehicleMileage) >= 0 && vehicleMileage !== null && vehicleMileage !== "" && vehicleMileage !== undefined ? Math.round(Number(vehicleMileage)) : null,
      conditionsText: typeof conditionsText === "string" && conditionsText.trim() ? conditionsText.trim().slice(0, 2000) : null,
      warrantyText: typeof warrantyText === "string" && warrantyText.trim() ? warrantyText.trim().slice(0, 2000) : null,
      amount: Math.round(amt),
      amountTaxMode: amountTaxMode === "ht" ? "ht" : "ttc",
      saleDate: date,
      note: typeof note === "string" && note.trim() ? note.trim().slice(0, 1000) : null,
      stockId: stockVal,
      createdBy: user.id,
    }).returning();
    if (stockVal != null) {
      await tx.update(dealerStockTable).set({ status: "sold", soldAt: new Date(), updatedAt: new Date(), ...(manualCommission != null ? { saleCommission: manualCommission, clientDeclaredPrice: manualDeclared, clientSettledAt: null, clientSettledBy: null } : {}) })
        .where(and(eq(dealerStockTable.id, stockVal), eq(dealerStockTable.dealerId, dealer.id)));
    }
    await logFinanceAudit(tx, dealer.id, user, "created", "manualSale", inserted.id,
      `Vente directe : ${inserted.vehicle} — ${inserted.amount} XOF (${inserted.saleDate})${stockVal != null ? ` — stock #${stockVal} marqué vendu` : ""}${manualCommission != null ? ` — dépôt-vente : prix annoncé au client ${manualDeclared ?? inserted.amount} XOF, commission ${manualCommission} XOF, à reverser ${(manualDeclared ?? inserted.amount) - manualCommission} XOF au client${consignmentClient ? ` ${consignmentClient}` : ""}` : ""}`);
    return inserted;
  });
  res.status(201).json(row);
});

// PATCH /dealers/:dealerId/accounting/manual-sales/:saleId — correct a direct sale (audit-logged)
router.patch("/dealers/:dealerId/accounting/manual-sales/:saleId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const saleId = Number(req.params.saleId);
  if (!Number.isInteger(saleId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const b = req.body ?? {};
  const patch: Partial<typeof dealerManualSalesTable.$inferInsert> = {};
  if (b.vehicle !== undefined) {
    if (typeof b.vehicle !== "string" || !b.vehicle.trim()) { res.status(400).json({ error: "vehicle is required" }); return; }
    patch.vehicle = b.vehicle.trim().slice(0, 200);
  }
  if (b.amount !== undefined) {
    const amt = Number(b.amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid amount" }); return; }
    patch.amount = Math.round(amt);
  }
  if (b.date !== undefined) {
    if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) { res.status(400).json({ error: "Invalid date" }); return; }
    patch.saleDate = b.date;
  }
  if (b.amountTaxMode !== undefined) {
    if (b.amountTaxMode !== "ttc" && b.amountTaxMode !== "ht") { res.status(400).json({ error: "Invalid amountTaxMode" }); return; }
    patch.amountTaxMode = b.amountTaxMode;
  }
  const optText = (key: string, col: "buyerName" | "buyerIdType" | "buyerIdNumber" | "vehicleColor" | "conditionsText" | "warrantyText" | "note", max: number) => {
    if (b[key] === undefined) return;
    patch[col] = typeof b[key] === "string" && b[key].trim() ? b[key].trim().slice(0, max) : null;
  };
  optText("buyerName", "buyerName", 200);
  optText("buyerIdType", "buyerIdType", 50);
  optText("buyerIdNumber", "buyerIdNumber", 100);
  optText("vehicleColor", "vehicleColor", 50);
  optText("conditionsText", "conditionsText", 2000);
  optText("warrantyText", "warrantyText", 2000);
  optText("note", "note", 1000);
  if (b.vehicleMileage !== undefined) {
    patch.vehicleMileage = b.vehicleMileage !== null && b.vehicleMileage !== "" && Number.isFinite(Number(b.vehicleMileage)) && Number(b.vehicleMileage) >= 0
      ? Math.round(Number(b.vehicleMileage)) : null;
  }
  if (!Object.keys(patch).length) { res.status(400).json({ error: "Nothing to update" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const row = await db.transaction(async (tx) => {
    // Row lock: the before-value, the update, and the journal entry form one
    // serialized unit, so concurrent corrections journal an unbroken chain.
    const [before] = await tx.select().from(dealerManualSalesTable)
      .where(and(eq(dealerManualSalesTable.id, saleId), eq(dealerManualSalesTable.dealerId, dealer.id)))
      .limit(1).for("update");
    if (!before) return null;
    if (before.cancelledAt) return "cancelled" as const; // cancelled lines are immutable
    const [updated] = await tx.update(dealerManualSalesTable).set(patch)
      .where(and(eq(dealerManualSalesTable.id, saleId), eq(dealerManualSalesTable.dealerId, dealer.id))).returning();
    const changes: string[] = [];
    if (patch.amount !== undefined && before.amount !== updated.amount) changes.push(`montant ${before.amount} → ${updated.amount} XOF`);
    if (patch.saleDate !== undefined && before.saleDate !== updated.saleDate) changes.push(`date ${before.saleDate} → ${updated.saleDate}`);
    if (patch.vehicle !== undefined && before.vehicle !== updated.vehicle) changes.push(`véhicule « ${before.vehicle} » → « ${updated.vehicle} »`);
    if (patch.buyerName !== undefined && before.buyerName !== updated.buyerName) changes.push(`acheteur « ${before.buyerName ?? "—"} » → « ${updated.buyerName ?? "—"} »`);
    if (patch.buyerIdNumber !== undefined && before.buyerIdNumber !== updated.buyerIdNumber) changes.push("pièce d'identité modifiée");
    if (patch.amountTaxMode !== undefined && before.amountTaxMode !== updated.amountTaxMode) changes.push(`montant ${updated.amountTaxMode === "ht" ? "HT" : "TTC"}`);
    for (const [k, label] of [["vehicleColor", "couleur"], ["vehicleMileage", "kilométrage"], ["conditionsText", "conditions"], ["warrantyText", "garantie"], ["note", "note"]] as const) {
      if ((patch as any)[k] !== undefined && (before as any)[k] !== (updated as any)[k]) changes.push(`${label} modifiée`);
    }
    await logFinanceAudit(tx, dealer.id, user, "updated", "manualSale", updated.id,
      `Vente directe ${updated.vehicle} corrigée${changes.length ? " — " + changes.join(", ") : ""}`);
    return updated;
  });
  if (row === "cancelled") { res.status(409).json({ error: "Une vente annulée ne peut plus être modifiée" }); return; }
  if (!row) { res.status(404).json({ error: "Sale not found" }); return; }
  res.json(row);
});

// PATCH /dealers/:dealerId/accounting/sales/listing/:listingId — correct a listing sale (price/date, audit-logged)
router.patch("/dealers/:dealerId/accounting/sales/listing/:listingId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const listingId = Number(req.params.listingId);
  if (!Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const b = req.body ?? {};
  const patch: Partial<typeof listingsTable.$inferInsert> = {};
  if (b.soldPrice !== undefined) {
    const amt = Number(b.soldPrice);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid soldPrice" }); return; }
    patch.soldPrice = Math.round(amt);
  }
  if (b.soldAt !== undefined) {
    if (typeof b.soldAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.soldAt)) { res.status(400).json({ error: "Invalid soldAt" }); return; }
    patch.soldAt = new Date(`${b.soldAt}T12:00:00Z`);
  }
  if (!Object.keys(patch).length) { res.status(400).json({ error: "Nothing to update" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const outcome = await db.transaction(async (tx) => {
    // Row lock: before-read, update, and journal entry are one serialized unit.
    const [before] = await tx.select({ id: listingsTable.id, title: listingsTable.title, status: listingsTable.status, price: listingsTable.price, soldPrice: listingsTable.soldPrice, soldAt: listingsTable.soldAt })
      .from(listingsTable).where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id)))
      .limit(1).for("update");
    if (!before) return "notfound" as const;
    if (before.status !== "sold") return "notsold" as const;
    const [updated] = await tx.update(listingsTable).set(patch)
      .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id)))
      .returning({ soldPrice: listingsTable.soldPrice, soldAt: listingsTable.soldAt });
    const changes: string[] = [];
    const beforeEff = before.soldPrice ?? before.price;
    if (patch.soldPrice !== undefined && beforeEff !== updated.soldPrice) changes.push(`prix de vente ${beforeEff} → ${updated.soldPrice} XOF`);
    if (patch.soldAt !== undefined && (before.soldAt?.toISOString().slice(0, 10) ?? "") !== (updated.soldAt?.toISOString().slice(0, 10) ?? "")) {
      changes.push(`date ${before.soldAt?.toISOString().slice(0, 10) ?? "—"} → ${updated.soldAt?.toISOString().slice(0, 10)}`);
    }
    await logFinanceAudit(tx, dealer.id, user, "updated", "listingSale", listingId,
      `Vente ${before.title} corrigée${changes.length ? " — " + changes.join(", ") : ""}`);
    return "ok" as const;
  });
  if (outcome === "notfound") { res.status(404).json({ error: "Sale not found" }); return; }
  if (outcome === "notsold") { res.status(409).json({ error: "Cette annonce n'est pas marquée vendue" }); return; }
  res.json({ ok: true });
});

// POST /dealers/:dealerId/accounting/manual-sales/:saleId/cancel — soft-cancel a direct sale (row stays, struck through; journaled)
router.post("/dealers/:dealerId/accounting/manual-sales/:saleId/cancel", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const saleId = Number(req.params.saleId);
  if (!Number.isInteger(saleId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const reason = typeof (req.body ?? {}).reason === "string" ? (req.body.reason as string).trim().slice(0, 300) : "";
  if (!reason) { res.status(400).json({ error: "Le motif de l'annulation est requis" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const outcome = await db.transaction(async (tx) => {
    const [sale] = await tx.select().from(dealerManualSalesTable)
      .where(and(eq(dealerManualSalesTable.id, saleId), eq(dealerManualSalesTable.dealerId, dealer.id)))
      .limit(1).for("update");
    if (!sale) return "notfound" as const;
    if (sale.cancelledAt) return "already" as const;
    await tx.update(dealerManualSalesTable)
      .set({ cancelledAt: new Date(), cancelledBy: user.id, cancelReason: reason })
      .where(eq(dealerManualSalesTable.id, saleId));
    // If the sale came from the stock ledger, the vehicle goes back to stock
    let stockNote = "";
    if (sale.stockId != null) {
      const [stk] = await tx.update(dealerStockTable)
        .set({ status: "in_stock", saleCommission: null, clientDeclaredPrice: null, soldAt: null, clientSettledAt: null, clientSettledBy: null, updatedAt: new Date() })
        .where(and(eq(dealerStockTable.id, sale.stockId), eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.status, "sold")))
        .returning({ id: dealerStockTable.id });
      if (stk) stockNote = `, véhicule stock n°${sale.stockId} remis en stock`;
    }
    await logFinanceAudit(tx, dealer.id, user, "cancelled", "manualSale", saleId,
      `Vente directe ${sale.vehicle} annulée (montant ${sale.amount} XOF, date ${sale.saleDate}) — motif : ${reason} — la ligne reste visible barrée${stockNote}`);
    return "ok" as const;
  });
  if (outcome === "notfound") { res.status(404).json({ error: "Sale not found" }); return; }
  if (outcome === "already") { res.status(409).json({ error: "Cette vente est déjà annulée" }); return; }
  res.json({ ok: true });
});

// POST /dealers/:dealerId/accounting/sales/listing/:listingId/cancel — cancel a listing sale:
// the listing goes back on sale (live if not expired, else expired) and the sale line
// stays in the ledger struck through; journaled.
router.post("/dealers/:dealerId/accounting/sales/listing/:listingId/cancel", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const listingId = Number(req.params.listingId);
  if (!Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const reason = typeof (req.body ?? {}).reason === "string" ? (req.body.reason as string).trim().slice(0, 300) : "";
  if (!reason) { res.status(400).json({ error: "Le motif de l'annulation est requis" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const outcome = await db.transaction(async (tx) => {
    const [lst] = await tx.select({ id: listingsTable.id, title: listingsTable.title, status: listingsTable.status, price: listingsTable.price, soldPrice: listingsTable.soldPrice, soldAt: listingsTable.soldAt, expiresAt: listingsTable.expiresAt, saleCancelledAt: listingsTable.saleCancelledAt })
      .from(listingsTable).where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id)))
      .limit(1).for("update");
    if (!lst) return "notfound" as const;
    if (lst.saleCancelledAt) return "already" as const;
    if (lst.status !== "sold") return "notsold" as const;
    const revertStatus = lst.expiresAt && lst.expiresAt.getTime() > Date.now() ? "live" as const : "expired" as const;
    const amount = lst.soldPrice ?? lst.price;
    // Snapshot the cancelled sale into its own immutable ledger line (manual-sales
    // table) BEFORE reverting the listing: a later re-sale of the same listing
    // overwrites soldAt/soldPrice, so the listing row cannot serve as the record.
    const [buyerRow] = await tx.select({ soldBuyerName: listingsTable.soldBuyerName, soldBuyerIdType: listingsTable.soldBuyerIdType, soldBuyerIdNumber: listingsTable.soldBuyerIdNumber })
      .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
    const now = new Date();
    await tx.insert(dealerManualSalesTable).values({
      dealerId: dealer.id,
      vehicle: lst.title.slice(0, 200),
      buyerName: buyerRow?.soldBuyerName ?? null,
      buyerIdType: buyerRow?.soldBuyerIdType ?? null,
      buyerIdNumber: buyerRow?.soldBuyerIdNumber ?? null,
      amount,
      saleDate: (lst.soldAt ?? now).toISOString().slice(0, 10),
      note: `Vente annulée — annonce n°${listingId} remise ${revertStatus === "live" ? "en vente" : "en statut expiré"}`,
      cancelReason: reason,
      cancelledAt: now,
      cancelledBy: user.id,
      createdBy: user.id,
    });
    await tx.update(listingsTable)
      .set({ status: revertStatus, soldAt: null, soldPrice: null, soldBuyerName: null, soldBuyerPhone: null, soldBuyerIdType: null, soldBuyerIdNumber: null, saleCancelledAt: null, saleCancelledBy: null })
      .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id)));
    // Marry-up mirror: markListingSold flips the linked stock row to 'sold';
    // cancelling the sale flips it back ('listed' if the listing is live again).
    const [stockBack] = await tx.update(dealerStockTable)
      .set({ status: revertStatus === "live" ? "listed" : "in_stock", saleCommission: null, clientDeclaredPrice: null, soldAt: null, clientSettledAt: null, clientSettledBy: null, updatedAt: new Date() })
      .where(and(eq(dealerStockTable.listingId, listingId), eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.status, "sold")))
      .returning({ id: dealerStockTable.id });
    await logFinanceAudit(tx, dealer.id, user, "cancelled", "listingSale", listingId,
      `Vente ${lst.title} annulée (montant ${amount} XOF${lst.soldAt ? `, vendue le ${lst.soldAt.toISOString().slice(0, 10)}` : ""}) — motif : ${reason} — annonce remise ${revertStatus === "live" ? "en ligne" : "en statut expiré"}${stockBack ? `, véhicule stock n°${stockBack.id} remis ${revertStatus === "live" ? "en vitrine" : "en stock"}` : ""}, la ligne annulée est conservée barrée dans le registre`);
    return "ok" as const;
  });
  if (outcome === "notfound") { res.status(404).json({ error: "Sale not found" }); return; }
  if (outcome === "already") { res.status(409).json({ error: "Cette vente est déjà annulée" }); return; }
  if (outcome === "notsold") { res.status(409).json({ error: "Cette annonce n'est pas marquée vendue" }); return; }
  res.json({ ok: true });
});

// DELETE /dealers/:dealerId/accounting/manual-sales/:saleId
router.delete("/dealers/:dealerId/accounting/manual-sales/:saleId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const saleId = Number(req.params.saleId);
  if (!Number.isInteger(saleId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const deleted = await db.transaction(async (tx) => {
    const [locked] = await tx.select({ cancelledAt: dealerManualSalesTable.cancelledAt }).from(dealerManualSalesTable)
      .where(and(eq(dealerManualSalesTable.id, saleId), eq(dealerManualSalesTable.dealerId, dealer.id)))
      .limit(1).for("update");
    if (locked?.cancelledAt) return "cancelled" as const; // cancelled lines are immutable
    const [row] = await tx.delete(dealerManualSalesTable)
      .where(and(eq(dealerManualSalesTable.id, saleId), eq(dealerManualSalesTable.dealerId, dealer.id))).returning();
    if (row) await logFinanceAudit(tx, dealer.id, user, "deleted", "manualSale", row.id,
      `Vente directe supprimée : ${row.vehicle} — ${row.amount} XOF (${row.saleDate})`);
    return row;
  });
  if (deleted === "cancelled") { res.status(409).json({ error: "Une vente annulée ne peut plus être supprimée" }); return; }
  if (!deleted) { res.status(404).json({ error: "Sale not found" }); return; }
  res.json({ ok: true });
});

// ─── Sale document templates (invoice + consent form) ───────────────────────
// Editable per dealer; {{placeholders}} are filled at generation time on the client.

const DOC_TEMPLATE_KINDS = ["invoice", "consent"] as const;
type DocTemplateKind = (typeof DOC_TEMPLATE_KINDS)[number];

export const DEFAULT_DOC_TEMPLATES: Record<DocTemplateKind, string> = {
  invoice: `FACTURE DE VENTE N° {{numero}}

{{concession}}
{{concession_adresse}}

Date : {{date}}

Client : {{acheteur}}
Téléphone : {{acheteur_tel}}

VÉHICULE VENDU
Désignation : {{vehicule}}
Immatriculation : {{plaque}}
N° de châssis (VIN) : {{vin}}
Année : {{annee}} — Couleur : {{couleur}} — Kilométrage : {{kilometrage}} km

PRIX DE VENTE : {{prix}} FCFA

CONDITIONS DE LA VENTE
{{conditions}}

Fait à ____________________, le {{date}}

Signature du vendeur                    Signature de l'acheteur
`,
  consent: `DÉCHARGE ET FORMULAIRE DE CONSENTEMENT

{{concession}}
{{concession_adresse}}

Je soussigné(e) {{acheteur}}, joignable au {{acheteur_tel}}, reconnais avoir acheté ce jour, {{date}}, le véhicule suivant auprès de {{concession}} :

Désignation : {{vehicule}}
Immatriculation : {{plaque}}
N° de châssis (VIN) : {{vin}}
Année : {{annee}} — Couleur : {{couleur}} — Kilométrage : {{kilometrage}} km
Prix : {{prix}} FCFA

Je déclare :
- avoir inspecté le véhicule et l'accepter dans l'état où il se trouve ;
- avoir pris connaissance des conditions de la vente ci-dessous ;
- décharger le vendeur de toute responsabilité postérieure à la livraison, sauf vices cachés prévus par la loi.

CONDITIONS PARTICULIÈRES
{{conditions}}

Fait à ____________________, le {{date}}

Signature de l'acheteur (précédée de « lu et approuvé »)
`,
};

// GET /dealers/:dealerId/doc-templates — both kinds, defaults when not customized
router.get("/dealers/:dealerId/doc-templates", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const rows = await db.select().from(dealerDocTemplatesTable).where(eq(dealerDocTemplatesTable.dealerId, dealer.id));
  const byKind = new Map(rows.map(r => [r.kind, r]));
  res.json(DOC_TEMPLATE_KINDS.map(kind => ({
    kind,
    body: byKind.get(kind)?.body ?? DEFAULT_DOC_TEMPLATES[kind],
    isCustom: byKind.has(kind),
    updatedAt: byKind.get(kind)?.updatedAt ?? null,
  })));
});

// PUT /dealers/:dealerId/doc-templates/:kind — upsert; empty body resets to default
router.put("/dealers/:dealerId/doc-templates/:kind", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const kind = String(req.params.kind);
  if (!(DOC_TEMPLATE_KINDS as readonly string[]).includes(kind)) { res.status(400).json({ error: "Invalid template kind" }); return; }
  const body = (req.body ?? {}).body;
  const user = (req as AuthenticatedRequest).user;
  if (body === null || body === "" || body === undefined) {
    // reset to default
    await db.transaction(async (tx) => {
      await tx.delete(dealerDocTemplatesTable)
        .where(and(eq(dealerDocTemplatesTable.dealerId, dealer.id), eq(dealerDocTemplatesTable.kind, kind)));
      await logFinanceAudit(tx, dealer.id, user, "updated", "docTemplate", null,
        `Modèle ${kind === "invoice" ? "facture de vente" : "décharge/consentement"} réinitialisé au modèle par défaut`);
    });
    res.json({ kind, body: DEFAULT_DOC_TEMPLATES[kind as DocTemplateKind], isCustom: false });
    return;
  }
  if (typeof body !== "string" || body.length > 20_000) { res.status(400).json({ error: "Invalid template body (max 20 000 caractères)" }); return; }
  const row = await db.transaction(async (tx) => {
    const [saved] = await tx.insert(dealerDocTemplatesTable)
      .values({ dealerId: dealer.id, kind, body, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [dealerDocTemplatesTable.dealerId, dealerDocTemplatesTable.kind],
        set: { body, updatedAt: new Date() },
      }).returning();
    await logFinanceAudit(tx, dealer.id, user, "updated", "docTemplate", saved.id,
      `Modèle ${kind === "invoice" ? "facture de vente" : "décharge/consentement"} modifié`);
    return saved;
  });
  res.json({ kind: row.kind, body: row.body, isCustom: true });
});

// GET /dealers/:dealerId/documents/sale/:listingId — data pack for filling templates
router.get("/dealers/:dealerId/documents/sale/:listingId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const listingId = Number(req.params.listingId);
  if (!Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid listing id" }); return; }
  const [listing] = await db.select().from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id))).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.status !== "sold" || !listing.soldAt) { res.status(409).json({ error: "Les documents de vente ne peuvent être générés que pour un véhicule vendu" }); return; }
  const [dealerRow] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
  // Stock row linked to this listing, if any (plate lives there)
  const [stockRow] = await db.select({ plate: dealerStockTable.plate, color: dealerStockTable.color, mileage: dealerStockTable.mileage, ownership: dealerStockTable.ownership, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice })
    .from(dealerStockTable).where(and(eq(dealerStockTable.listingId, listingId), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
  // Dépôt-vente: the BUYER's invoice shows the real amount paid; the announced price
  // only drives the owner's payout (settle flow), never the buyer's documents.
  // Linked official invoice, if already recorded — lets the client pre-populate buyer & price
  const [linkedInvoice] = await db.select({
      number: dealerInvoicesTable.number,
      customerName: dealerInvoicesTable.customerName,
      customerPhone: dealerInvoicesTable.customerPhone,
      amount: dealerInvoicesTable.amount,
    }).from(dealerInvoicesTable)
    .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), eq(dealerInvoicesTable.listingId, listingId))).limit(1);
  res.json({
    invoice: linkedInvoice ?? null,
    // Buyer captured when the listing was marked sold — pre-fills the documents dialog
    acheteur: listing.soldBuyerName ?? "",
    acheteur_tel: listing.soldBuyerPhone ?? "",
    piece_type: listing.soldBuyerIdType ?? "",
    piece_numero: listing.soldBuyerIdNumber ?? "",
    garantie: (listing as any).warrantyText ?? "",
    vatRate: dealerRow?.vatRate ?? 18,
    logo: dealerRow?.logoUrl ?? "",
    concession: dealerRow?.name ?? "",
    concession_adresse: [dealerRow?.address, dealerRow?.city].filter(Boolean).join(", "),
    vehicule: listing.title,
    plaque: stockRow?.plate ?? "",
    vin: listing.vin ?? "",
    annee: listing.year ?? "",
    couleur: listing.color ?? stockRow?.color ?? "",
    kilometrage: listing.mileage ?? stockRow?.mileage ?? "",
    prix: listing.soldPrice ?? listing.price,
    soldAt: listing.soldAt,
  });
});

// POST /dealers/:dealerId/documents/sale/:listingId/invoice — record the official
// sale invoice in Facturation. Idempotent: one issued invoice per listing
// (UNIQUE dealer_invoices.listing_id); repeat calls return the existing invoice
// so the printed number always matches the register.
router.post("/dealers/:dealerId/documents/sale/:listingId/invoice", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const listingId = Number(req.params.listingId);
  if (!Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid listing id" }); return; }
  const [listing] = await db.select().from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id))).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.status !== "sold" || !listing.soldAt) { res.status(409).json({ error: "Le véhicule n'est pas marqué vendu" }); return; }
  const { customerName, customerPhone, amount } = req.body ?? {};
  if (typeof customerName !== "string" || !customerName.trim()) { res.status(400).json({ error: "customerName is required" }); return; }
  const amt = Number(amount ?? (listing.soldPrice ?? listing.price));
  if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid amount" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const issueDate = new Date().toISOString().slice(0, 10);
  const year = issueDate.slice(0, 4);
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(853211, ${dealer.id})`);
    const [existing] = await tx.select().from(dealerInvoicesTable)
      .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), eq(dealerInvoicesTable.listingId, listingId))).limit(1);
    if (existing) return { invoice: existing, created: false };
    const [{ count: n }] = await tx.select({ count: sql<number>`count(*)::int` })
      .from(dealerInvoicesTable)
      .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), sql`${dealerInvoicesTable.number} LIKE ${"FAC-" + year + "-%"}`));
    const number = `FAC-${year}-${String(n + 1).padStart(4, "0")}`;
    const [inserted] = await tx.insert(dealerInvoicesTable).values({
      dealerId: dealer.id,
      direction: "issued",
      number,
      customerName: customerName.trim().slice(0, 200),
      customerPhone: typeof customerPhone === "string" && customerPhone.trim() ? customerPhone.trim().slice(0, 30) : null,
      label: `Vente ${listing.title}`.slice(0, 200),
      amount: Math.round(amt),
      issueDate,
      dueDate: issueDate,
      note: "Générée depuis les documents de vente",
      listingId,
      createdBy: user.id,
    }).returning();
    await logFinanceAudit(tx, dealer.id, user, "created", "invoice", inserted.id,
      `Facture de vente ${inserted.number} : ${inserted.customerName} — ${inserted.amount} XOF (annonce #${listingId})`);
    return { invoice: inserted, created: true };
  });
  res.status(result.created ? 201 : 200).json(result.invoice);
});

// POST /dealers/:dealerId/documents/sale/:listingId/archive — store the exact
// generated document (upsert per listing+kind) so it can be reprinted later.
router.post("/dealers/:dealerId/documents/sale/:listingId/archive", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const listingId = Number(req.params.listingId);
  if (!Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid listing id" }); return; }
  const [listing] = await db.select({ id: listingsTable.id, status: listingsTable.status, soldAt: listingsTable.soldAt })
    .from(listingsTable).where(and(eq(listingsTable.id, listingId), eq(listingsTable.dealerId, dealer.id))).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.status !== "sold" || !listing.soldAt) { res.status(409).json({ error: "Le véhicule n'est pas marqué vendu" }); return; }
  const { kind, content, number } = req.body ?? {};
  if (kind !== "invoice" && kind !== "consent") { res.status(400).json({ error: "Invalid kind" }); return; }
  if (typeof content !== "string" || !content.trim() || content.length > 400_000) { res.status(400).json({ error: "Invalid content" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const bindingError = await checkRemoteSignatureBinding(dealer.id, content, { saleKind: "listing", saleId: listingId, kind });
  if (bindingError) { res.status(400).json({ error: bindingError }); return; }
  // Append-only: every generation is archived as a new immutable row (audit trail of issued documents)
  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx.insert(dealerSaleDocumentsTable).values({
      dealerId: dealer.id,
      listingId,
      kind,
      number: typeof number === "string" && number.trim() ? number.trim().slice(0, 40) : null,
      content,
      createdBy: user.id,
    }).returning();
    await logFinanceAudit(tx, dealer.id, user, "created", "saleDocument", inserted.id,
      `Document de vente archivé : ${kind === "invoice" ? "facture" : "décharge"}${inserted.number ? " " + inserted.number : ""} (annonce #${listingId})`);
    return inserted;
  });
  res.status(201).json(row);
});

// GET /dealers/:dealerId/documents/sale/:listingId/archive — stored documents for a sale
router.get("/dealers/:dealerId/documents/sale/:listingId/archive", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const listingId = Number(req.params.listingId);
  if (!Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid listing id" }); return; }
  const rows = await db.select().from(dealerSaleDocumentsTable)
    .where(and(eq(dealerSaleDocumentsTable.dealerId, dealer.id), eq(dealerSaleDocumentsTable.listingId, listingId)))
    .orderBy(desc(dealerSaleDocumentsTable.createdAt));
  res.json(rows);
});

// ─── Documents for direct (manual) sales ────────────────────────────────────
// Same flow as listing sales, but the data pack is built entirely from the
// manual-sale record: everything captured in the sale form (buyer, ID document,
// color/mileage, conditions, warranty, TTC/HT amount) pre-fills the documents.

async function loadManualSale(req: Parameters<typeof loadDealerForSection>[0], res: Response) {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return null;
  const saleId = Number(req.params.saleId);
  if (!Number.isInteger(saleId)) { res.status(400).json({ error: "Invalid sale id" }); return null; }
  const [sale] = await db.select().from(dealerManualSalesTable)
    .where(and(eq(dealerManualSalesTable.id, saleId), eq(dealerManualSalesTable.dealerId, dealer.id))).limit(1);
  if (!sale) { res.status(404).json({ error: "Vente introuvable" }); return null; }
  return { dealer, sale };
}

// GET /dealers/:dealerId/documents/manual-sale/:saleId — data pack for filling templates
router.get("/dealers/:dealerId/documents/manual-sale/:saleId", requireAuth, async (req, res): Promise<void> => {
  const ctx = await loadManualSale(req, res);
  if (!ctx) return;
  const { dealer, sale } = ctx;
  const [dealerRow] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
  const [stockRow] = sale.stockId != null
    ? await db.select({ plate: dealerStockTable.plate, color: dealerStockTable.color, mileage: dealerStockTable.mileage, vin: dealerStockTable.vin, year: dealerStockTable.year, ownership: dealerStockTable.ownership, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice })
        .from(dealerStockTable).where(and(eq(dealerStockTable.id, sale.stockId), eq(dealerStockTable.dealerId, dealer.id))).limit(1)
    : [];
  const [linkedInvoice] = await db.select({
      number: dealerInvoicesTable.number,
      customerName: dealerInvoicesTable.customerName,
      customerPhone: dealerInvoicesTable.customerPhone,
      amount: dealerInvoicesTable.amount,
    }).from(dealerInvoicesTable)
    .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), eq(dealerInvoicesTable.manualSaleId, sale.id))).limit(1);
  const vatRate = dealerRow?.vatRate ?? 18;
  // Documents always show the TTC price: HT-recorded amounts are grossed up.
  // Buyer documents always show the real TTC price paid: HT-recorded amounts are grossed up.
  // (Dépôt-vente: the announced price only affects the owner's payout, not the buyer's invoice.)
  const prixTtc = sale.amountTaxMode === "ht" ? Math.round(sale.amount * (1 + vatRate / 100)) : sale.amount;
  res.json({
    invoice: linkedInvoice ?? null,
    acheteur: sale.buyerName ?? "",
    piece_type: sale.buyerIdType ?? "",
    piece_numero: sale.buyerIdNumber ?? "",
    conditions: sale.conditionsText ?? "",
    garantie: sale.warrantyText ?? "",
    vatRate,
    logo: dealerRow?.logoUrl ?? "",
    concession: dealerRow?.name ?? "",
    concession_adresse: [dealerRow?.address, dealerRow?.city].filter(Boolean).join(", "),
    vehicule: sale.vehicle,
    plaque: stockRow?.plate ?? "",
    vin: stockRow?.vin ?? "",
    annee: stockRow?.year ?? "",
    couleur: sale.vehicleColor ?? stockRow?.color ?? "",
    kilometrage: sale.vehicleMileage ?? stockRow?.mileage ?? "",
    prix: prixTtc,
    soldAt: sale.saleDate,
  });
});

// POST /dealers/:dealerId/documents/manual-sale/:saleId/invoice — record the official
// invoice for a direct sale. Idempotent per sale (UNIQUE dealer_invoices.manual_sale_id).
router.post("/dealers/:dealerId/documents/manual-sale/:saleId/invoice", requireAuth, async (req, res): Promise<void> => {
  const ctx = await loadManualSale(req, res);
  if (!ctx) return;
  const { dealer, sale } = ctx;
  const { customerName, customerPhone, amount } = req.body ?? {};
  if (typeof customerName !== "string" || !customerName.trim()) { res.status(400).json({ error: "customerName is required" }); return; }
  // Invoices are TTC: when no explicit amount is given, gross up HT-recorded sales
  // exactly like the data-pack route so the official invoice never records an HT figure.
  const [vrRow] = await db.select({ vatRate: dealersTable.vatRate }).from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
  const defaultTtc = sale.amountTaxMode === "ht" ? Math.round(sale.amount * (1 + (vrRow?.vatRate ?? 18) / 100)) : sale.amount;
  const amt = Number(amount ?? defaultTtc);
  if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000_000) { res.status(400).json({ error: "Invalid amount" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const issueDate = new Date().toISOString().slice(0, 10);
  const year = issueDate.slice(0, 4);
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(853211, ${dealer.id})`);
    const [existing] = await tx.select().from(dealerInvoicesTable)
      .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), eq(dealerInvoicesTable.manualSaleId, sale.id))).limit(1);
    if (existing) return { invoice: existing, created: false };
    const [{ count: n }] = await tx.select({ count: sql<number>`count(*)::int` })
      .from(dealerInvoicesTable)
      .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), sql`${dealerInvoicesTable.number} LIKE ${"FAC-" + year + "-%"}`));
    const number = `FAC-${year}-${String(n + 1).padStart(4, "0")}`;
    const [inserted] = await tx.insert(dealerInvoicesTable).values({
      dealerId: dealer.id,
      direction: "issued",
      number,
      customerName: customerName.trim().slice(0, 200),
      customerPhone: typeof customerPhone === "string" && customerPhone.trim() ? customerPhone.trim().slice(0, 30) : null,
      label: `Vente ${sale.vehicle}`.slice(0, 200),
      amount: Math.round(amt),
      issueDate,
      dueDate: issueDate,
      note: "Générée depuis les documents de vente",
      manualSaleId: sale.id,
      createdBy: user.id,
    }).returning();
    await logFinanceAudit(tx, dealer.id, user, "created", "invoice", inserted.id,
      `Facture de vente ${inserted.number} : ${inserted.customerName} — ${inserted.amount} XOF (vente directe #${sale.id})`);
    return { invoice: inserted, created: true };
  });
  res.status(result.created ? 201 : 200).json(result.invoice);
});

// POST /dealers/:dealerId/documents/manual-sale/:saleId/archive — append-only archive
router.post("/dealers/:dealerId/documents/manual-sale/:saleId/archive", requireAuth, async (req, res): Promise<void> => {
  const ctx = await loadManualSale(req, res);
  if (!ctx) return;
  const { dealer, sale } = ctx;
  const { kind, content, number } = req.body ?? {};
  if (kind !== "invoice" && kind !== "consent") { res.status(400).json({ error: "Invalid kind" }); return; }
  if (typeof content !== "string" || !content.trim() || content.length > 400_000) { res.status(400).json({ error: "Invalid content" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const bindingError = await checkRemoteSignatureBinding(dealer.id, content, { saleKind: "manual", saleId: sale.id, kind });
  if (bindingError) { res.status(400).json({ error: bindingError }); return; }
  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx.insert(dealerSaleDocumentsTable).values({
      dealerId: dealer.id,
      manualSaleId: sale.id,
      kind,
      number: typeof number === "string" && number.trim() ? number.trim().slice(0, 40) : null,
      content,
      createdBy: user.id,
    }).returning();
    await logFinanceAudit(tx, dealer.id, user, "created", "saleDocument", inserted.id,
      `Document de vente archivé : ${kind === "invoice" ? "facture" : "décharge"}${inserted.number ? " " + inserted.number : ""} (vente directe #${sale.id})`);
    return inserted;
  });
  res.status(201).json(row);
});

// GET /dealers/:dealerId/documents/manual-sale/:saleId/archive — stored documents
router.get("/dealers/:dealerId/documents/manual-sale/:saleId/archive", requireAuth, async (req, res): Promise<void> => {
  const ctx = await loadManualSale(req, res);
  if (!ctx) return;
  const rows = await db.select().from(dealerSaleDocumentsTable)
    .where(and(eq(dealerSaleDocumentsTable.dealerId, ctx.dealer.id), eq(dealerSaleDocumentsTable.manualSaleId, ctx.sale.id)))
    .orderBy(desc(dealerSaleDocumentsTable.createdAt));
  res.json(rows);
});

// ─── Customer invoices (Facturation) ─────────────────────────────────────────

function validateInvoiceBody(res: Response, b: Record<string, unknown>, partial: boolean): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  const fail = (msg: string) => { res.status(400).json({ error: msg }); return null; };
  if (!partial || b.customerName !== undefined) {
    if (typeof b.customerName !== "string" || !b.customerName.trim()) return fail("customerName is required");
    out.customerName = b.customerName.trim().slice(0, 200);
  }
  if (b.customerPhone !== undefined) {
    out.customerPhone = typeof b.customerPhone === "string" && b.customerPhone.trim() ? b.customerPhone.trim().slice(0, 30) : null;
  }
  if (!partial || b.label !== undefined) {
    if (typeof b.label !== "string" || !b.label.trim()) return fail("label is required");
    out.label = b.label.trim().slice(0, 300);
  }
  if (!partial || b.amount !== undefined) {
    const n = Number(b.amount);
    if (!Number.isFinite(n) || n <= 0 || n > 10_000_000_000) return fail("Invalid amount");
    out.amount = Math.round(n);
  }
  if (!partial || b.issueDate !== undefined) {
    if (typeof b.issueDate !== "string" || !isValidIsoDate(b.issueDate)) return fail("Invalid issueDate");
    out.issueDate = b.issueDate;
  }
  if (!partial || b.dueDate !== undefined) {
    if (typeof b.dueDate !== "string" || !isValidIsoDate(b.dueDate)) return fail("Invalid dueDate");
    out.dueDate = b.dueDate;
  }
  if (b.note !== undefined) {
    out.note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  }
  if (b.attachmentUrl !== undefined) {
    if (b.attachmentUrl === null || b.attachmentUrl === "") { out.attachmentUrl = null; }
    else if (typeof b.attachmentUrl !== "string" || b.attachmentUrl.length > 500
      || !(b.attachmentUrl.startsWith("/api/storage/") || b.attachmentUrl.startsWith("https://"))) {
      return fail("Invalid attachmentUrl");
    } else { out.attachmentUrl = b.attachmentUrl; }
  }
  return out;
}

// GET /dealers/:dealerId/invoicing?startDate&endDate&status
router.get("/dealers/:dealerId/invoicing", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  const conds = [eq(dealerInvoicesTable.dealerId, dealer.id)];
  // Match on issue date in range OR payment date in range, so invoices issued
  // before the period but settled inside it still show up (and count in totals).
  if (start || end) {
    const issueConds = [];
    if (start) issueConds.push(gte(dealerInvoicesTable.issueDate, start));
    if (end)   issueConds.push(lte(dealerInvoicesTable.issueDate, end));
    const paidConds = [];
    if (start) paidConds.push(gte(dealerInvoicesTable.paidAt, new Date(`${start}T00:00:00Z`)));
    if (end)   paidConds.push(lte(dealerInvoicesTable.paidAt, new Date(`${end}T23:59:59.999Z`)));
    conds.push(or(and(...issueConds), and(...paidConds))!);
  }
  const status = req.query.status;
  if (status === "pending" || status === "paid") conds.push(eq(dealerInvoicesTable.status, status));
  const direction = req.query.direction;
  if (direction === "issued" || direction === "received") conds.push(eq(dealerInvoicesTable.direction, direction));
  const rows = await db.select().from(dealerInvoicesTable)
    .where(and(...conds))
    .orderBy(desc(dealerInvoicesTable.issueDate), desc(dealerInvoicesTable.id));
  res.json(rows);
});

// POST /dealers/:dealerId/invoicing
router.post("/dealers/:dealerId/invoicing", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const { user } = req as AuthenticatedRequest;
  const body = validateInvoiceBody(res, req.body ?? {}, false);
  if (!body) return;
  if ((body.dueDate as string) < (body.issueDate as string)) { res.status(400).json({ error: "dueDate must be on or after issueDate" }); return; }
  const rawDirection = (req.body ?? {}).direction ?? "issued";
  if (rawDirection !== "issued" && rawDirection !== "received") { res.status(400).json({ error: "Invalid direction" }); return; }
  const direction = rawDirection as "issued" | "received";
  const prefix = direction === "received" ? "FR" : "FAC";

  // Sequential per-dealer invoice number, allocated atomically:
  // an advisory xact lock serializes concurrent creations for the same dealer,
  // and UNIQUE(dealer_id, number) is the database-level backstop.
  const year = (body.issueDate as string).slice(0, 4);
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(853211, ${dealer.id})`);
    const [{ count: existing }] = await tx.select({ count: sql<number>`count(*)::int` })
      .from(dealerInvoicesTable)
      .where(and(eq(dealerInvoicesTable.dealerId, dealer.id), sql`${dealerInvoicesTable.number} LIKE ${prefix + "-" + year + "-%"}`));
    const number = `${prefix}-${year}-${String(existing + 1).padStart(4, "0")}`;
    const [inserted] = await tx.insert(dealerInvoicesTable).values({
      dealerId: dealer.id,
      direction,
      number,
      customerName: body.customerName as string,
      customerPhone: (body.customerPhone as string | null) ?? null,
      label: body.label as string,
      amount: body.amount as number,
      issueDate: body.issueDate as string,
      dueDate: body.dueDate as string,
      note: (body.note as string | null) ?? null,
      attachmentUrl: (body.attachmentUrl as string | null) ?? null,
      createdBy: user.id,
    }).returning();
    await logFinanceAudit(tx, dealer.id, user, "created", "invoice", inserted.id,
      `Facture ${direction === "received" ? "fournisseur reçue" : "client"} ${inserted.number} : ${inserted.customerName} — ${inserted.amount} XOF (émise ${inserted.issueDate}, échéance ${inserted.dueDate})`);
    return inserted;
  });
  res.status(201).json(row);
});

// PATCH /dealers/:dealerId/invoicing/:invoiceId — edit fields or mark paid/unpaid
router.patch("/dealers/:dealerId/invoicing/:invoiceId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const invoiceId = Number(req.params.invoiceId);
  if (!Number.isInteger(invoiceId)) { res.status(400).json({ error: "Invalid invoiceId" }); return; }
  const { user } = req as AuthenticatedRequest;

  const [before] = await db.select().from(dealerInvoicesTable)
    .where(and(eq(dealerInvoicesTable.id, invoiceId), eq(dealerInvoicesTable.dealerId, dealer.id))).limit(1);
  if (!before) { res.status(404).json({ error: "Invoice not found" }); return; }

  const patch = validateInvoiceBody(res, req.body ?? {}, true);
  if (!patch) return;
  const rawStatus = (req.body ?? {}).status;
  if (rawStatus !== undefined) {
    if (rawStatus !== "pending" && rawStatus !== "paid") { res.status(400).json({ error: "Invalid status" }); return; }
    patch.status = rawStatus;
    // Keep the original payment timestamp if the invoice is already paid.
    if (rawStatus === "paid") { if (before.status !== "paid") patch.paidAt = new Date(); }
    else patch.paidAt = null;
  }
  const issue = (patch.issueDate as string | undefined) ?? before.issueDate;
  const due   = (patch.dueDate as string | undefined) ?? before.dueDate;
  if (due < issue) { res.status(400).json({ error: "dueDate must be on or after issueDate" }); return; }
  if (!Object.keys(patch).length) { res.status(400).json({ error: "Nothing to update" }); return; }

  const row = await db.transaction(async (tx) => {
  const [row] = await tx.update(dealerInvoicesTable).set(patch)
    .where(and(eq(dealerInvoicesTable.id, invoiceId), eq(dealerInvoicesTable.dealerId, dealer.id)))
    .returning();

  const changes: string[] = [];
  if (patch.status !== undefined && before.status !== row.status) changes.push(row.status === "paid" ? (before.direction === "received" ? "marquée payée" : "marquée encaissée") : "repassée en attente");
  if (patch.amount !== undefined && before.amount !== row.amount) changes.push(`montant ${before.amount} → ${row.amount} XOF`);
  if (patch.customerName !== undefined && before.customerName !== row.customerName) changes.push(`client « ${before.customerName} » → « ${row.customerName} »`);
  if (patch.dueDate !== undefined && before.dueDate !== row.dueDate) changes.push(`échéance ${before.dueDate} → ${row.dueDate}`);
  if (patch.issueDate !== undefined && before.issueDate !== row.issueDate) changes.push(`émission ${before.issueDate} → ${row.issueDate}`);
  if (patch.label !== undefined && before.label !== row.label) changes.push("objet modifié");
  // Received (supplier) invoices: the linked dealer_expenses row is the single
  // ledger entry. Keep it in perfect sync on every mutation while paid
  // (upsert amount/label/attachment too, not just on status flips) and remove
  // it when un-paid, so reports never drift from the invoice.
  if (row.direction === "received") {
    if (row.status === "paid") {
      const ledgerValues = {
        dealerId: dealer.id,
        invoiceId: row.id,
        category: "fournisseurs",
        label: `Facture ${row.number} — ${row.customerName}`,
        amount: row.amount,
        date: (row.paidAt ?? new Date()).toISOString().slice(0, 10),
        note: row.label,
        receiptUrl: row.attachmentUrl,
        createdBy: user.id,
      };
      await tx.insert(dealerExpensesTable).values(ledgerValues)
        .onConflictDoUpdate({
          target: dealerExpensesTable.invoiceId,
          set: { label: ledgerValues.label, amount: ledgerValues.amount, note: ledgerValues.note, receiptUrl: ledgerValues.receiptUrl },
        });
    } else {
      await tx.delete(dealerExpensesTable).where(eq(dealerExpensesTable.invoiceId, row.id));
    }
  }
  await logFinanceAudit(tx, dealer.id, user,
    patch.status === "paid" ? (before.direction === "received" ? "paid" : "collected") : "updated", "invoice", row.id,
    `Facture ${row.number} (${row.customerName})${changes.length ? " — " + changes.join(", ") : " modifiée"}`);
  return row;
  });
  res.json(row);
});

// DELETE /dealers/:dealerId/invoicing/:invoiceId
router.delete("/dealers/:dealerId/invoicing/:invoiceId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const invoiceId = Number(req.params.invoiceId);
  if (!Number.isInteger(invoiceId)) { res.status(400).json({ error: "Invalid invoiceId" }); return; }
  const { user } = req as AuthenticatedRequest;
  const row = await db.transaction(async (tx) => {
    const [deleted] = await tx.delete(dealerInvoicesTable)
      .where(and(eq(dealerInvoicesTable.id, invoiceId), eq(dealerInvoicesTable.dealerId, dealer.id)))
      .returning();
    if (!deleted) return null;
    await logFinanceAudit(tx, dealer.id, user, "deleted", "invoice", deleted.id,
      `Facture ${deleted.number} supprimée : ${deleted.customerName} — ${deleted.amount} XOF (statut ${deleted.status === "paid" ? (deleted.direction === "received" ? "payée" : "encaissée") : "en attente"})`);
    return deleted;
  });
  if (!row) { res.status(404).json({ error: "Invoice not found" }); return; }
  res.json({ ok: true });
});

// GET /dealers/:dealerId/accounting/audit?startDate&endDate
// Read-only, append-only audit trail of every accounting action.
// The table is protected by a database trigger that rejects UPDATE/DELETE.
router.get("/dealers/:dealerId/accounting/audit", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  const conds = [eq(dealerFinanceAuditTable.dealerId, dealer.id)];
  if (start) conds.push(gte(dealerFinanceAuditTable.createdAt, new Date(`${start}T00:00:00Z`)));
  if (end)   conds.push(lte(dealerFinanceAuditTable.createdAt, new Date(`${end}T23:59:59.999Z`)));
  const rows = await db.select().from(dealerFinanceAuditTable)
    .where(and(...conds))
    .orderBy(desc(dealerFinanceAuditTable.createdAt))
    .limit(500);
  res.json(rows);
});

// GET /dealers/:dealerId/accounting/invoices?startDate&endDate
// Automated invoicing log: platform purchases (boosts, listing fees…) made by the
// dealer's owner account, with backend-calculated VAT/Net/Gross breakdown.
router.get("/dealers/:dealerId/accounting/invoices", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  const conds = [eq(paymentsTable.userId, dealer.userId), eq(paymentsTable.status, "completed")];
  if (start) conds.push(gte(paymentsTable.createdAt, new Date(`${start}T00:00:00Z`)));
  if (end)   conds.push(lte(paymentsTable.createdAt, new Date(`${end}T23:59:59.999Z`)));
  const rows = await db.select().from(paymentsTable).where(and(...conds)).orderBy(desc(paymentsTable.createdAt));
  const invoices = rows.map((pmt) => {
    const gross = pmt.amount;
    const net = Math.round(gross / (1 + VAT_RATE / 100));
    return {
      id: pmt.id,
      date: pmt.createdAt,
      type: pmt.type,
      reference: pmt.reference,
      provider: pmt.provider,
      currency: pmt.currency,
      vatRate: VAT_RATE,
      net,
      taxAmount: gross - net,
      gross,
    };
  });
  res.json({ vatRate: VAT_RATE, invoices });
});

// GET /dealers/:dealerId/reporting/summary?startDate&endDate
// Read-only aggregates powering the Financials & Reporting executive panel.
router.get("/dealers/:dealerId/reporting/summary", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["rapports"]);
  if (!dealer) return;
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  const startTs = start ? new Date(`${start}T00:00:00Z`) : null;
  const endTs   = end   ? new Date(`${end}T23:59:59.999Z`) : null;

  // Platform spend: completed platform purchases (boosts, fees…) by the dealer owner — an OUTGOING
  const payConds = [eq(paymentsTable.userId, dealer.userId), eq(paymentsTable.status, "completed")];
  if (startTs) payConds.push(gte(paymentsTable.createdAt, startTs));
  if (endTs)   payConds.push(lte(paymentsTable.createdAt, endTs));
  const pays = await db
    .select({ id: paymentsTable.id, amount: paymentsTable.amount, type: paymentsTable.type, createdAt: paymentsTable.createdAt })
    .from(paymentsTable).where(and(...payConds));

  // Revenue: vehicles actually SOLD by the dealer in range
  const saleConds = [eq(listingsTable.dealerId, dealer.id), eq(listingsTable.status, "sold" as const)];
  if (startTs) saleConds.push(gte(listingsTable.soldAt, startTs));
  if (endTs)   saleConds.push(lte(listingsTable.soldAt, endTs));
  const salesRaw = await db
    .select({ id: listingsTable.id, price: sql<number>`COALESCE(${listingsTable.soldPrice}, ${listingsTable.price})`, vehicleType: listingsTable.vehicleType, soldAt: listingsTable.soldAt })
    .from(listingsTable).where(and(...saleConds));
  // Dépôt-vente: the gross amount belongs to the vehicle's owner — only the dealer's
  // commission is revenue. (Commission missing = 0 revenue rather than overstating.)
  const consignSold = await db.select({ listingId: dealerStockTable.listingId, saleCommission: dealerStockTable.saleCommission, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice })
    .from(dealerStockTable)
    .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.ownership, "client"), eq(dealerStockTable.status, "sold"), isNotNull(dealerStockTable.listingId)));
  const commissionByListing = new Map(consignSold.map(c => [c.listingId as number, c]));
  // Dealer revenue on consignment = real price - client payout, where payout = announced price - commission
  const sales = salesRaw.map(sl => {
    const c = commissionByListing.get(sl.id);
    if (!c) return sl;
    const payout = (c.clientDeclaredPrice ?? sl.price) - (c.saleCommission ?? 0);
    return { ...sl, price: Math.max(0, sl.price - Math.max(0, payout)) };
  });
  // Manual (direct) sales count as revenue too — same consignment rule via their stock row
  const manConds = [eq(dealerManualSalesTable.dealerId, dealer.id), isNull(dealerManualSalesTable.cancelledAt)];
  if (start) manConds.push(gte(dealerManualSalesTable.saleDate, start));
  if (end)   manConds.push(lte(dealerManualSalesTable.saleDate, end));
  const manualSalesRows = await db.select({ id: dealerManualSalesTable.id, amount: dealerManualSalesTable.amount, saleDate: dealerManualSalesTable.saleDate, stockId: dealerManualSalesTable.stockId })
    .from(dealerManualSalesTable).where(and(...manConds));
  const manualStockIds = manualSalesRows.map(mr => mr.stockId).filter((v): v is number => v != null);
  const manualConsign = manualStockIds.length > 0
    ? await db.select({ id: dealerStockTable.id, saleCommission: dealerStockTable.saleCommission, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice })
        .from(dealerStockTable)
        .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.ownership, "client"), inArray(dealerStockTable.id, manualStockIds)))
    : [];
  const manualConsignById = new Map(manualConsign.map(c => [c.id, c]));
  for (const mr of manualSalesRows) {
    const c = mr.stockId != null ? manualConsignById.get(mr.stockId) : undefined;
    const payout = c ? Math.max(0, (c.clientDeclaredPrice ?? mr.amount) - (c.saleCommission ?? 0)) : 0;
    sales.push({ id: -mr.id, price: c ? Math.max(0, mr.amount - payout) : mr.amount, vehicleType: "car", soldAt: new Date(`${mr.saleDate}T12:00:00Z`) });
  }

  // Manual expenses in range
  const expConds = [eq(dealerExpensesTable.dealerId, dealer.id)];
  if (start) expConds.push(gte(dealerExpensesTable.date, start));
  if (end)   expConds.push(lte(dealerExpensesTable.date, end));
  const exps = await db
    .select({ amount: dealerExpensesTable.amount, category: dealerExpensesTable.category, date: dealerExpensesTable.date })
    .from(dealerExpensesTable).where(and(...expConds));

  // Activity signals: bookings + leads for busy-hours / busy-days trends
  const bookConds = [eq(bookingsTable.dealerId, dealer.id)];
  if (startTs) bookConds.push(gte(bookingsTable.scheduledAt, startTs));
  if (endTs)   bookConds.push(lte(bookingsTable.scheduledAt, endTs));
  const books = await db.select({ scheduledAt: bookingsTable.scheduledAt }).from(bookingsTable).where(and(...bookConds));

  const leadConds = [eq(dealerLeadsTable.dealerId, dealer.id)];
  if (startTs) leadConds.push(gte(dealerLeadsTable.createdAt, startTs));
  if (endTs)   leadConds.push(lte(dealerLeadsTable.createdAt, endTs));
  const leads = await db.select({ createdAt: dealerLeadsTable.createdAt }).from(dealerLeadsTable).where(and(...leadConds));

  const totalRevenue   = sales.reduce((a, sl) => a + sl.price, 0);
  const platformSpend  = pays.reduce((a, pmt) => a + pmt.amount, 0);
  const manualExpenses = exps.reduce((a, e2) => a + e2.amount, 0);
  const totalExpenses  = manualExpenses + platformSpend;
  const profit = totalRevenue - totalExpenses;

  const spanDays = start && end
    ? Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1)
    : 30;

  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0 }));
  const byWeekday = Array.from({ length: 7 }, (_, dow) => ({ weekday: dow, count: 0 }));
  for (const b2 of books) { const dt = b2.scheduledAt; if (!dt) continue; byHour[dt.getUTCHours()].count++; byWeekday[dt.getUTCDay()].count++; }
  for (const l2 of leads) { const dt = l2.createdAt; if (!dt) continue; byHour[dt.getUTCHours()].count++; byWeekday[dt.getUTCDay()].count++; }

  const byMonth: Record<string, { revenue: number; expenses: number }> = {};
  for (const sl of sales) { if (!sl.soldAt) continue; const k = sl.soldAt.toISOString().slice(0, 7); (byMonth[k] ??= { revenue: 0, expenses: 0 }).revenue += sl.price; }
  for (const pmt of pays) { const k = pmt.createdAt.toISOString().slice(0, 7); (byMonth[k] ??= { revenue: 0, expenses: 0 }).expenses += pmt.amount; }
  for (const e2 of exps)  { const k = e2.date.slice(0, 7); (byMonth[k] ??= { revenue: 0, expenses: 0 }).expenses += e2.amount; }

  const revenueByVehicleCategory: Record<string, number> = {};
  for (const sl of sales) revenueByVehicleCategory[sl.vehicleType] = (revenueByVehicleCategory[sl.vehicleType] ?? 0) + sl.price;

  const platformSpendByType: Record<string, number> = {};
  for (const pmt of pays) platformSpendByType[pmt.type] = (platformSpendByType[pmt.type] ?? 0) + pmt.amount;

  const expensesByCategory: Record<string, number> = { ...(platformSpend > 0 ? { platform: platformSpend } : {}) };
  for (const e2 of exps) expensesByCategory[e2.category] = (expensesByCategory[e2.category] ?? 0) + e2.amount;

  res.json({
    range: { start, end },
    kpis: {
      totalRevenue,
      vehiclesSold: sales.length,
      totalExpenses,
      platformSpend,
      profit,
      profitMarginPct: totalRevenue > 0 ? Math.round((profit / totalRevenue) * 1000) / 10 : null,
      overheadBurnPerDay: Math.round(totalExpenses / spanDays),
      bookings: books.length,
      leads: leads.length,
    },
    revenueByVehicleCategory,
    platformSpendByType,
    expensesByCategory,
    byMonth: Object.entries(byMonth).sort(([a2], [b3]) => a2.localeCompare(b3)).map(([month, v]) => ({ month, ...v, profit: v.revenue - v.expenses })),
    byHour,
    byWeekday,
  });
});

// GET /dealers/:dealerId/reporting/ai?startDate&endDate
// AI Prediction Core: cash-flow forecast + optimization summary (Gemini).
router.get("/dealers/:dealerId/reporting/ai", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["rapports"]);
  if (!dealer) return;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) { res.status(503).json({ error: "AI indisponible (clé manquante)" }); return; }

  // Reuse the summary aggregates by querying inline (compact set)
  const pr = parseDateRange(req, res);
  if (!pr) return;
  const { start, end } = pr;
  const startTs = start ? new Date(`${start}T00:00:00Z`) : null;
  const endTs   = end   ? new Date(`${end}T23:59:59.999Z`) : null;
  const payConds = [eq(paymentsTable.userId, dealer.userId), eq(paymentsTable.status, "completed")];
  if (startTs) payConds.push(gte(paymentsTable.createdAt, startTs));
  if (endTs)   payConds.push(lte(paymentsTable.createdAt, endTs));
  const pays = await db.select({ amount: paymentsTable.amount, type: paymentsTable.type, createdAt: paymentsTable.createdAt }).from(paymentsTable).where(and(...payConds));
  const saleConds2 = [eq(listingsTable.dealerId, dealer.id), eq(listingsTable.status, "sold" as const)];
  if (startTs) saleConds2.push(gte(listingsTable.soldAt, startTs));
  if (endTs)   saleConds2.push(lte(listingsTable.soldAt, endTs));
  const salesRaw2 = await db.select({ id: listingsTable.id, price: sql<number>`COALESCE(${listingsTable.soldPrice}, ${listingsTable.price})`, soldAt: listingsTable.soldAt }).from(listingsTable).where(and(...saleConds2));
  // Dépôt-vente: only the dealer's commission is revenue (same rule as /reporting/summary)
  const consignSold2 = await db.select({ listingId: dealerStockTable.listingId, saleCommission: dealerStockTable.saleCommission, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice })
    .from(dealerStockTable)
    .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.ownership, "client"), eq(dealerStockTable.status, "sold"), isNotNull(dealerStockTable.listingId)));
  const commByListing2 = new Map(consignSold2.map(c => [c.listingId as number, c]));
  const sales = salesRaw2.map(sl => {
    const c = commByListing2.get(sl.id);
    if (!c) return sl;
    const payout = (c.clientDeclaredPrice ?? sl.price) - (c.saleCommission ?? 0);
    return { ...sl, price: Math.max(0, sl.price - Math.max(0, payout)) };
  });
  // Manual (direct) sales count as revenue too — same consignment rule via their stock row
  const manConds2 = [eq(dealerManualSalesTable.dealerId, dealer.id), isNull(dealerManualSalesTable.cancelledAt)];
  if (start) manConds2.push(gte(dealerManualSalesTable.saleDate, start));
  if (end)   manConds2.push(lte(dealerManualSalesTable.saleDate, end));
  const manualRows2 = await db.select({ id: dealerManualSalesTable.id, amount: dealerManualSalesTable.amount, saleDate: dealerManualSalesTable.saleDate, stockId: dealerManualSalesTable.stockId })
    .from(dealerManualSalesTable).where(and(...manConds2));
  const manualStockIds2 = manualRows2.map(mr => mr.stockId).filter((v): v is number => v != null);
  const manualConsign2 = manualStockIds2.length > 0
    ? await db.select({ id: dealerStockTable.id, saleCommission: dealerStockTable.saleCommission, clientDeclaredPrice: dealerStockTable.clientDeclaredPrice })
        .from(dealerStockTable)
        .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.ownership, "client"), inArray(dealerStockTable.id, manualStockIds2)))
    : [];
  const manualConsignById2 = new Map(manualConsign2.map(c => [c.id, c]));
  for (const mr of manualRows2) {
    const c = mr.stockId != null ? manualConsignById2.get(mr.stockId) : undefined;
    const payout = c ? Math.max(0, (c.clientDeclaredPrice ?? mr.amount) - (c.saleCommission ?? 0)) : 0;
    sales.push({ id: -mr.id, price: c ? Math.max(0, mr.amount - payout) : mr.amount, soldAt: new Date(`${mr.saleDate}T12:00:00Z`) });
  }
  const expConds = [eq(dealerExpensesTable.dealerId, dealer.id)];
  if (start) expConds.push(gte(dealerExpensesTable.date, start));
  if (end)   expConds.push(lte(dealerExpensesTable.date, end));
  const exps = await db.select({ amount: dealerExpensesTable.amount, category: dealerExpensesTable.category, date: dealerExpensesTable.date }).from(dealerExpensesTable).where(and(...expConds));

  const byMonth: Record<string, { revenue: number; expenses: number }> = {};
  for (const sl of sales) { if (!sl.soldAt) continue; const k = sl.soldAt.toISOString().slice(0, 7); (byMonth[k] ??= { revenue: 0, expenses: 0 }).revenue += sl.price; }
  for (const pmt of pays) { const k = pmt.createdAt.toISOString().slice(0, 7); (byMonth[k] ??= { revenue: 0, expenses: 0 }).expenses += pmt.amount; }
  for (const e2 of exps)  { const k = e2.date.slice(0, 7); (byMonth[k] ??= { revenue: 0, expenses: 0 }).expenses += e2.amount; }
  const expensesByCategory: Record<string, number> = {};
  for (const e2 of exps) expensesByCategory[e2.category] = (expensesByCategory[e2.category] ?? 0) + e2.amount;
  const platformSpend = pays.reduce((a, pmt) => a + pmt.amount, 0);
  const totalRevenue = sales.reduce((a, sl) => a + sl.price, 0);
  const totalExpenses = exps.reduce((a, e2) => a + e2.amount, 0) + platformSpend;

  const prompt = `Tu es un analyste financier pour un concessionnaire automobile en Côte d'Ivoire (devise XOF).
Période analysée : ${start ?? "début"} → ${end ?? "aujourd'hui"}.
Revenus (ventes de véhicules) : ${totalRevenue} XOF sur ${sales.length} ventes.
Dépenses totales : ${totalExpenses} XOF (dont achats plateforme : ${platformSpend} XOF). Détail dépenses manuelles par catégorie : ${JSON.stringify(expensesByCategory)}.
Évolution mensuelle (revenus/dépenses) : ${JSON.stringify(byMonth)}.

Réponds en français, format JSON strict avec exactement ces clés :
{"cashflowForecast": "prévision de trésorerie pour les 3 prochains mois en 2-4 phrases, avec des montants estimés",
 "optimization": "3 recommandations concrètes d'optimisation en phrases courtes séparées par des sauts de ligne",
 "healthScore": <nombre 0-100 évaluant la santé financière>}
Si les données sont trop limitées, dis-le honnêtement dans les textes. Ne mets AUCUN texte hors du JSON.`;

  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, responseMimeType: "application/json" } }),
    });
    if (!resp.ok) {
      console.error("[reporting/ai] Gemini error", resp.status, await resp.text().catch(() => ""));
      res.status(502).json({ error: "Le service d'analyse IA est temporairement indisponible" });
      return;
    }
    const data: any = await resp.json();
    const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    let parsed: any = null;
    try { parsed = JSON.parse(text); } catch { /* fall through */ }
    if (!parsed || typeof parsed.cashflowForecast !== "string" || typeof parsed.optimization !== "string") {
      res.status(502).json({ error: "Réponse IA invalide, réessayez" });
      return;
    }
    res.json({
      cashflowForecast: parsed.cashflowForecast,
      optimization: parsed.optimization,
      healthScore: typeof parsed.healthScore === "number" ? Math.max(0, Math.min(100, Math.round(parsed.healthScore))) : null,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[reporting/ai] failed:", err);
    res.status(502).json({ error: "Le service d'analyse IA est temporairement indisponible" });
  }
});


// ════════════════════════════════════════════════════════════════════════════
// Vehicle stock ledger (section: stock) — separate sale/rental imports (Excel)
// ════════════════════════════════════════════════════════════════════════════

const STOCK_PURPOSES = ["sale", "rental"] as const;
type StockPurpose = typeof STOCK_PURPOSES[number];

function normPlate(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const p = String(v).toUpperCase().replace(/\s+/g, "").trim();
  return p.length >= 2 && p.length <= 20 ? p : null;
}
function normVin(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const x = String(v).toUpperCase().replace(/\s+/g, "");
  return x.length >= 5 && x.length <= 20 ? x : null;
}
function normStr(v: unknown, max = 100): string | null {
  if (v == null) return null;
  const x = String(v).trim();
  return x ? x.slice(0, max) : null;
}
function normInt(v: unknown, min: number, max: number): number | null {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[\s,]/g, ""));
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : null;
}
function normCondition(v: unknown): "new" | "used" | null {
  if (typeof v !== "string") return null;
  const x = v.trim().toLowerCase();
  if (["new", "neuf", "neuve", "nouveau"].includes(x)) return "new";
  if (["used", "occasion", "occas", "usagé", "usage", "ancien", "old"].includes(x)) return "used";
  return null;
}

/** Map a tolerant set of French/English column headers to canonical field names. */
const STOCK_HEADER_MAP: Record<string, string> = {
  "immatriculation": "plate", "plaque": "plate", "immat": "plate", "plate": "plate", "numero": "plate", "n° plaque": "plate",
  "vin": "vin", "chassis": "vin", "châssis": "vin", "n° de série": "vin", "numéro de série": "vin",
  "marque": "make", "make": "make",
  "modele": "model", "modèle": "model", "model": "model",
  "annee": "year", "année": "year", "year": "year",
  "couleur": "color", "color": "color",
  "etat": "condition", "état": "condition", "condition": "condition", "neuf/occasion": "condition",
  "kilometrage": "mileage", "kilométrage": "mileage", "km": "mileage", "mileage": "mileage",
  "prix": "price", "price": "price", "prix de vente": "price",
  "tarif journalier": "dailyRate", "tarif": "dailyRate", "prix/jour": "dailyRate", "daily rate": "dailyRate", "location/jour": "dailyRate",
  "note": "note", "notes": "note", "remarque": "note", "commentaire": "note",
  "proprietaire": "ownership", "propriétaire": "ownership", "ownership": "ownership",
  "client": "clientName", "nom du client": "clientName", "client name": "clientName",
  "téléphone client": "clientPhone", "telephone client": "clientPhone", "tél client": "clientPhone", "tel client": "clientPhone", "client phone": "clientPhone",
  "commission %": "commissionPercent", "commission%": "commissionPercent", "commission (%)": "commissionPercent", "marge %": "commissionPercent", "marge (%)": "commissionPercent", "commission percent": "commissionPercent",
  "frais de parc": "forecourtFeeWeekly", "frais de parc/sem": "forecourtFeeWeekly", "frais de parc hebdo": "forecourtFeeWeekly", "frais parc": "forecourtFeeWeekly", "forecourt fee": "forecourtFeeWeekly",
  "options": "features", "équipements": "features", "equipements": "features", "options & équipements": "features", "options & equipements": "features", "features": "features",
  "prix d'achat": "purchasePrice", "achat": "purchasePrice", "coût d'achat": "purchasePrice", "cout d'achat": "purchasePrice", "purchase price": "purchasePrice", "prix achat": "purchasePrice", "acquisition": "purchasePrice",
};

function normOwnership(v: unknown): "dealer" | "client" | null {
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase();
  if (!t) return null;
  if (["client", "dépôt-vente", "depot-vente", "client (dépôt-vente)", "client (depot-vente)"].includes(t)) return "client";
  if (["concession", "dealer", "concessionnaire"].includes(t)) return "dealer";
  return null;
}

type StockRowInput = { plate: string | null; vin: string | null; make: string | null; model: string | null; year: number | null; color: string | null; condition: "new" | "used" | null; mileage: number | null; price: number | null; dailyRate: number | null; note: string | null; ownership: "dealer" | "client" | null; ownershipRaw: string | null; clientName: string | null; clientPhone: string | null; commissionPercent: number | null; commissionPercentRaw: string | null; forecourtFeeWeekly: number | null; features: string[] | null; purchasePrice: number | null; purchasePriceSeen: boolean };

/** Flat label→key and key→key lookup built from VEHICLE_OPTIONS equivalent */
const STOCK_OPTION_LOOKUP: Record<string, string> = {
  "climatisation": "aircon", "air conditioning": "aircon", "aircon": "aircon", "clim": "aircon",
  "sièges chauffants": "heated_seats", "heated seats": "heated_seats", "heated_seats": "heated_seats",
  "sièges en cuir": "leather_seats", "cuir": "leather_seats", "leather seats": "leather_seats", "leather_seats": "leather_seats",
  "toit ouvrant": "sunroof", "sunroof": "sunroof",
  "vitres électriques": "electric_windows", "electric windows": "electric_windows", "electric_windows": "electric_windows",
  "rétroviseurs électriques": "electric_mirrors", "electric mirrors": "electric_mirrors", "electric_mirrors": "electric_mirrors",
  "accès sans clé": "keyless_entry", "keyless entry": "keyless_entry", "keyless_entry": "keyless_entry",
  "démarrage sans clé": "start_stop", "start stop": "start_stop", "start_stop": "start_stop",
  "clé de rechange": "spare_key", "spare key": "spare_key", "spare_key": "spare_key",
  "bluetooth": "bluetooth",
  "port usb": "usb", "usb": "usb",
  "gps": "gps", "gps / navigation": "gps", "navigation": "gps",
  "écran tactile": "screen", "touchscreen": "screen", "screen": "screen",
  "caméra de recul": "camera_rear", "rear camera": "camera_rear", "camera_rear": "camera_rear",
  "caméra 360°": "camera_360", "360 camera": "camera_360", "camera_360": "camera_360",
  "radar de recul": "parking_sensors", "parking sensors": "parking_sensors", "parking_sensors": "parking_sensors",
  "abs": "abs",
  "airbags": "airbags",
  "esp": "esp",
  "aide au maintien de voie": "lane_assist", "lane assist": "lane_assist", "lane_assist": "lane_assist",
  "régulateur de vitesse": "cruise_control", "cruise control": "cruise_control", "cruise_control": "cruise_control",
  "régulateur adaptatif": "adaptive_cruise", "adaptive cruise": "adaptive_cruise", "adaptive_cruise": "adaptive_cruise",
  "boîte automatique": "automatic", "automatique": "automatic", "automatic": "automatic",
  "4x4 / 4wd": "4wd", "4x4": "4wd", "4wd": "4wd",
  "transmission intégrale": "awd", "awd": "awd",
  "turbo": "turbo",
  "hybride": "hybrid", "hybrid": "hybrid",
  "jantes alliage": "alloy_wheels", "alloy wheels": "alloy_wheels", "alloy_wheels": "alloy_wheels", "jantes": "alloy_wheels",
  "attelage remorque": "tow_bar", "tow bar": "tow_bar", "tow_bar": "tow_bar",
  "barres de toit": "roof_rack", "roof rack": "roof_rack", "roof_rack": "roof_rack",
  "phares led / xénon": "led_lights", "led lights": "led_lights", "led_lights": "led_lights", "led": "led_lights", "xénon": "led_lights",
  "feux anti-brouillard": "fog_lights", "fog lights": "fog_lights", "fog_lights": "fog_lights",
};

function parseStockRow(raw: Record<string, unknown>): StockRowInput {
  const mapped: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = STOCK_HEADER_MAP[k.trim().toLowerCase()];
    if (key && mapped[key] === undefined) mapped[key] = v;
  }
  return {
    plate: normPlate(mapped.plate),
    vin: normVin(mapped.vin),
    make: normStr(mapped.make, 60),
    model: normStr(mapped.model, 80),
    year: normInt(mapped.year, 1900, 2100),
    color: normStr(mapped.color, 40),
    condition: normCondition(mapped.condition),
    mileage: normInt(mapped.mileage, 0, 5_000_000),
    price: normInt(mapped.price, 0, 10_000_000_000),
    dailyRate: normInt(mapped.dailyRate, 0, 100_000_000),
    note: normStr(mapped.note, 500),
    ownership: normOwnership(mapped.ownership),
    ownershipRaw: typeof mapped.ownership === "string" && mapped.ownership.trim() ? mapped.ownership.trim() : null,
    clientName: normStr(mapped.clientName, 120),
    clientPhone: normStr(mapped.clientPhone, 30),
    commissionPercent: (() => {
      if (mapped.commissionPercent === undefined || mapped.commissionPercent === null || mapped.commissionPercent === "") return null;
      const pc = Number(String(mapped.commissionPercent).replace("%", "").replace(",", ".").trim());
      // Same contract as the API: 0..100, at most 2 decimals (else treated as invalid → import error)
      return Number.isFinite(pc) && pc >= 0 && pc <= 100 && Math.round(pc * 100) / 100 === pc ? pc : null;
    })(),
    commissionPercentRaw: mapped.commissionPercent !== undefined && mapped.commissionPercent !== null && String(mapped.commissionPercent).trim() !== "" ? String(mapped.commissionPercent).trim() : null,
    forecourtFeeWeekly: (() => {
      const v = normInt(mapped.forecourtFeeWeekly, 0, 100_000_000);
      return v ?? null;
    })(),
    features: (() => {
      const raw = mapped.features;
      if (raw == null || raw === "") return null;
      const parts = String(raw).split(/[,;|]+/).map((s: string) => s.trim()).filter(Boolean);
      const keys = parts.map((p: string) => STOCK_OPTION_LOOKUP[p.toLowerCase()] ?? null).filter(Boolean) as string[];
      return keys.length ? [...new Set(keys)] : null;
    })(),
    purchasePrice: normInt(mapped.purchasePrice, 0, 10_000_000_000),
    purchasePriceSeen: mapped.purchasePrice !== undefined,
  };
}

/** Read a multipart body and return the first file part as a raw Buffer (binary-safe). */
function extractMultipartBinary(req: import("express").Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const contentType = req.headers["content-type"] ?? "";
    const m = contentType.match(/boundary=([^\s;]+)/);
    if (!m) { reject(new Error("Missing multipart boundary")); return; }
    const delim = Buffer.from(`--${m[1]}`);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > maxBytes + 10_000) { reject(new Error("FILE_TOO_LARGE")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("error", reject);
    req.on("end", () => {
      try {
        const body = Buffer.concat(chunks);
        let start = body.indexOf(delim);
        while (start !== -1) {
          const headerEnd = body.indexOf("\r\n\r\n", start);
          if (headerEnd === -1) break;
          const headers = body.slice(start, headerEnd).toString("utf8");
          if (/filename=/i.test(headers)) {
            const contentStart = headerEnd + 4;
            const next = body.indexOf(delim, contentStart);
            const contentEnd = next === -1 ? body.length : next - 2; // strip trailing \r\n
            const buf = body.slice(contentStart, contentEnd);
            if (buf.length > maxBytes) { reject(new Error("FILE_TOO_LARGE")); return; }
            resolve(buf);
            return;
          }
          start = body.indexOf(delim, headerEnd);
        }
        reject(new Error("No file part found"));
      } catch (err) { reject(err); }
    });
  });
}

function stockPurposeParam(req: import("express").Request): StockPurpose | null {
  const p = typeof req.query.purpose === "string" ? req.query.purpose : "";
  return (STOCK_PURPOSES as readonly string[]).includes(p) ? (p as StockPurpose) : null;
}

// GET /dealers/:dealerId/stock?purpose=sale|rental&status=
router.get("/dealers/:dealerId/stock", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "annonces"]);
  if (!dealer) return;
  const conds = [eq(dealerStockTable.dealerId, dealer.id)];
  const purpose = stockPurposeParam(req);
  if (purpose) conds.push(eq(dealerStockTable.purpose, purpose));
  const st = typeof req.query.status === "string" && ["in_stock", "listed", "sold"].includes(req.query.status) ? req.query.status : null;
  if (st) conds.push(eq(dealerStockTable.status, st));
  const rows = await db.select().from(dealerStockTable).where(and(...conds)).orderBy(desc(dealerStockTable.updatedAt)).limit(1000);
  // Per-vehicle expense totals are financial data — only exposed to callers with accounting access
  const canSeeFinance = await hasDealerSection((req as AuthenticatedRequest).user.id, dealer as { id: number; userId: number }, ["compta"]);
  if (!canSeeFinance) { res.json(rows.map(r => ({ ...r, expensesTotal: null, expensesCount: null }))); return; }
  const totals = rows.length ? await db.select({
    stockId: dealerExpensesTable.stockId,
    total: sum(dealerExpensesTable.amount).mapWith(Number),
    count: count(dealerExpensesTable.id).mapWith(Number),
  }).from(dealerExpensesTable)
    .where(and(eq(dealerExpensesTable.dealerId, dealer.id), inArray(dealerExpensesTable.stockId, rows.map(r => r.id))))
    .groupBy(dealerExpensesTable.stockId) : [];
  const byStock = new Map(totals.map(t => [t.stockId, t]));
  const feeTotals = rows.length ? await db.select({
    stockId: dealerStockFeePaymentsTable.stockId,
    total: sum(dealerStockFeePaymentsTable.amount).mapWith(Number),
  }).from(dealerStockFeePaymentsTable)
    .where(and(eq(dealerStockFeePaymentsTable.dealerId, dealer.id), inArray(dealerStockFeePaymentsTable.stockId, rows.map(r => r.id))))
    .groupBy(dealerStockFeePaymentsTable.stockId) : [];
  const feeByStock = new Map(feeTotals.map(t => [t.stockId, t.total ?? 0]));
  res.json(rows.map(r => {
    const fee = computeFeeAccrual(r, feeByStock.get(r.id) ?? 0);
    return { ...r, expensesTotal: byStock.get(r.id)?.total ?? 0, expensesCount: byStock.get(r.id)?.count ?? 0, feeAccrued: fee.accrued, feePaid: fee.paid, feeBalance: fee.balance, feeWeeks: fee.weeks };
  }));
});

// GET /dealers/:dealerId/stock/options — minimal id/label list for expense attribution.
// Available to accounting staff too (they tag expenses to vehicles without stock permission).
router.get("/dealers/:dealerId/stock/options", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "annonces", "compta"]);
  if (!dealer) return;
  const rows = await db.select({
    id: dealerStockTable.id,
    plate: dealerStockTable.plate,
    make: dealerStockTable.make,
    model: dealerStockTable.model,
    year: dealerStockTable.year,
    color: dealerStockTable.color,
    mileage: dealerStockTable.mileage,
    status: dealerStockTable.status,
    ownership: dealerStockTable.ownership,
    clientName: dealerStockTable.clientName,
    commissionPercent: dealerStockTable.commissionPercent,
    listingId: dealerStockTable.listingId,
  }).from(dealerStockTable).where(eq(dealerStockTable.dealerId, dealer.id)).orderBy(desc(dealerStockTable.updatedAt)).limit(1000);
  res.json(rows);
});

// GET /dealers/:dealerId/stock/decode-vin?vin= — auto-fill vehicle fields from VIN
router.get("/dealers/:dealerId/stock/decode-vin", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "annonces"]);
  if (!dealer) return;
  // Respect the platform-level vin_lookup_enabled toggle (default: on)
  const [setting] = await db.select().from(siteSettingsTable).where(eq(siteSettingsTable.key, "vin_lookup_enabled")).limit(1);
  if (setting?.value === "false") {
    res.status(403).json({ error: "Le décodage VIN est désactivé." });
    return;
  }
  const rawVin = (typeof req.query.vin === "string" ? req.query.vin : "").trim().toUpperCase();
  if (!VIN_REGEX.test(rawVin)) {
    res.status(400).json({ error: "VIN invalide — 17 caractères requis (I, O, Q exclus)" });
    return;
  }
  const globalVinKey = env.globalVin.apiKey;
  if (globalVinKey) {
    const raw = await decodeViaGlobalVin(rawVin, globalVinKey);
    if (raw) { res.json(buildVinResponse(rawVin, raw)); return; }
  }
  try {
    const raw = await decodeViaNhtsa(rawVin);
    if (raw) { res.json(buildVinResponse(rawVin, raw)); return; }
    res.status(422).json({ error: "VIN inconnu — remplissez les champs manuellement" });
  } catch {
    res.status(422).json({ error: "Service VIN indisponible — remplissez les champs manuellement" });
  }
});

// GET /dealers/:dealerId/stock/template?purpose= — downloadable Excel import template
router.get("/dealers/:dealerId/stock/template", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "annonces"]);
  if (!dealer) return;
  const purpose = stockPurposeParam(req) ?? "sale";
  const headers = purpose === "rental"
    ? ["Immatriculation", "VIN", "Marque", "Modèle", "Année", "Couleur", "État", "Kilométrage", "Tarif journalier", "Propriétaire", "Client", "Téléphone client", "Commission %", "Frais de parc/sem", "Note", "Prix d'achat", "Options"]
    : ["Immatriculation", "VIN", "Marque", "Modèle", "Année", "Couleur", "État", "Kilométrage", "Prix", "Propriétaire", "Client", "Téléphone client", "Commission %", "Frais de parc/sem", "Note", "Prix d'achat", "Options"];
  const example = purpose === "rental"
    ? ["1234AB01", "VF1RFB00X12345678", "Toyota", "Corolla", 2021, "Blanc", "Occasion", 45000, 35000, "Concession", "", "", "", "", "", 0, "Climatisation, GPS / Navigation, ABS"]
    : ["5678CD01", "JTDBT923771234567", "Toyota", "Yaris", 2019, "Gris", "Occasion", 82000, 6500000, "Concession", "", "", "", "", "", 5000000, "Climatisation, Bluetooth, ABS, Airbags"];
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, purpose === "rental" ? "Stock location" : "Stock vente");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="stock-${purpose === "rental" ? "location" : "vente"}.xlsx"`);
  res.send(buf);
});

// GET /dealers/:dealerId/stock/:stockId — single row (used by the sell-form prefill)
router.get("/dealers/:dealerId/stock/:stockId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "annonces"]);
  if (!dealer) return;
  const stockId = Number(req.params.stockId);
  if (!Number.isInteger(stockId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(dealerStockTable)
    .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Stock item not found" }); return; }
  res.json(row);
});

/**
 * Forecourt-fee accrual for a client-owned vehicle: charged per started week,
 * from the day the vehicle entered stock until it is sold (sold_at) or today.
 */
function computeFeeAccrual(row: { forecourtFeeWeekly: number | null; createdAt: Date; soldAt: Date | null; ownership: string }, paidTotal: number) {
  if (row.ownership !== "client" || row.forecourtFeeWeekly == null || row.forecourtFeeWeekly <= 0) {
    return { weeklyFee: row.forecourtFeeWeekly ?? null, weeks: 0, accrued: 0, paid: paidTotal, balance: 0 };
  }
  const end = row.soldAt ? new Date(row.soldAt).getTime() : Date.now();
  const startMs = new Date(row.createdAt).getTime();
  const days = Math.max(0, Math.floor((end - startMs) / 86_400_000));
  const weeks = Math.floor(days / 7) + 1; // week 1 starts on intake day
  const accrued = weeks * row.forecourtFeeWeekly;
  return { weeklyFee: row.forecourtFeeWeekly, weeks, accrued, paid: paidTotal, balance: Math.max(0, accrued - paidTotal) };
}

function validateStockBody(res: Response, body: Record<string, unknown>, partial: boolean): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  const fail = (msg: string) => { res.status(400).json({ error: msg }); return null; };
  if (body.purpose !== undefined) {
    if (!(STOCK_PURPOSES as readonly string[]).includes(body.purpose as string)) return fail("purpose invalide (sale|rental)");
    out.purpose = body.purpose;
  } else if (!partial) return fail("purpose requis (sale|rental)");
  if (body.plate !== undefined) {
    if (body.plate === null || body.plate === "") out.plate = null;
    else { const pl = normPlate(body.plate); if (!pl) return fail("Immatriculation invalide"); out.plate = pl; }
  }
  if (body.vin !== undefined) out.vin = body.vin === null || body.vin === "" ? null : normVin(body.vin);
  for (const [k, max] of [["make", 60], ["model", 80], ["color", 40]] as const) {
    if (body[k] !== undefined) out[k] = normStr(body[k], max);
  }
  if (body.condition !== undefined) out.condition = body.condition === null || body.condition === "" ? null : (normCondition(body.condition) ?? undefined);
  if (out.condition === undefined && body.condition) return fail("État invalide (neuf|occasion)");
  if (body.year !== undefined) out.year = normInt(body.year, 1900, 2100);
  if (body.mileage !== undefined) out.mileage = normInt(body.mileage, 0, 5_000_000);
  if (body.price !== undefined) out.price = normInt(body.price, 0, 10_000_000_000);
  if (body.dailyRate !== undefined) out.dailyRate = normInt(body.dailyRate, 0, 100_000_000);
  if (body.note !== undefined) out.note = normStr(body.note, 500);
  if (body.ownership !== undefined) {
    if (!["dealer", "client"].includes(body.ownership as string)) return fail("ownership invalide (dealer|client)");
    out.ownership = body.ownership;
    if (body.ownership === "dealer") { out.clientName = null; out.clientPhone = null; out.commissionPercent = null; out.forecourtFeeWeekly = null; }
  }
  if (body.clientName !== undefined && out.clientName === undefined) out.clientName = normStr(body.clientName, 120);
  if (body.clientPhone !== undefined && out.clientPhone === undefined) out.clientPhone = normStr(body.clientPhone, 30);
  if (body.commissionPercent !== undefined && out.commissionPercent === undefined) {
    if (body.commissionPercent === null || body.commissionPercent === "") out.commissionPercent = null;
    else {
      const pc = Number(body.commissionPercent);
      if (!Number.isFinite(pc) || pc < 0 || pc > 100) return fail("Le pourcentage de commission doit etre entre 0 et 100");
      if (Math.round(pc * 100) / 100 !== pc) return fail("Le pourcentage de commission accepte au plus 2 décimales");
      out.commissionPercent = pc;
    }
  }
  if (body.forecourtFeeWeekly !== undefined && out.forecourtFeeWeekly === undefined) {
    if (body.forecourtFeeWeekly === null || body.forecourtFeeWeekly === "") out.forecourtFeeWeekly = null;
    else {
      const fw = Number(body.forecourtFeeWeekly);
      if (!Number.isFinite(fw) || !Number.isInteger(fw) || fw < 0 || fw > 100_000_000) return fail("Frais de parc hebdomadaire invalides");
      out.forecourtFeeWeekly = fw;
    }
  }
  if (body.status !== undefined) {
    if (!["in_stock", "listed", "sold"].includes(body.status as string)) return fail("Statut invalide");
    out.status = body.status;
  }
  if (body.listingId !== undefined) out.listingId = body.listingId === null ? null : (Number.isInteger(Number(body.listingId)) ? Number(body.listingId) : null);
  if (body.branchId !== undefined) {
    out.branchId = body.branchId === null || body.branchId === "" ? null : String(body.branchId).trim().slice(0, 80);
  }
  if (body.purchasePrice !== undefined) {
    if (body.purchasePrice === null || body.purchasePrice === "") { out.purchasePrice = null; }
    else {
      const pp = Number(body.purchasePrice);
      if (!Number.isFinite(pp) || pp < 0 || pp > 10_000_000_000) return fail("purchasePrice invalide");
      out.purchasePrice = Math.round(pp);
    }
  }
  if (body.features !== undefined) {
    if (body.features === null || (Array.isArray(body.features) && body.features.length === 0)) {
      out.features = null;
    } else if (Array.isArray(body.features)) {
      const clean = body.features.filter((f: unknown) => typeof f === "string" && f.length <= 60).slice(0, 60);
      out.features = clean.length ? JSON.stringify(clean) : null;
    }
  }
  // ── Rental-specific fields ────────────────────────────────────────────────
  if (body.withDriver !== undefined) {
    out.withDriver = body.withDriver === true || body.withDriver === "true" ? "true" : "false";
  }
  if (body.rentalAmenities !== undefined) {
    if (body.rentalAmenities === null || (Array.isArray(body.rentalAmenities) && (body.rentalAmenities as unknown[]).length === 0)) {
      out.rentalAmenities = null;
    } else if (Array.isArray(body.rentalAmenities)) {
      const clean = (body.rentalAmenities as unknown[]).filter((f): f is string => typeof f === "string" && f.length <= 40).slice(0, 20);
      out.rentalAmenities = clean.length ? JSON.stringify(clean) : null;
    }
  }
  if (body.rentalDeposit !== undefined) {
    if (body.rentalDeposit === null || body.rentalDeposit === "") { out.rentalDeposit = null; }
    else {
      const rd = Number(body.rentalDeposit);
      if (!Number.isFinite(rd) || rd < 0 || rd > 100_000_000) return fail("rentalDeposit invalide");
      out.rentalDeposit = Math.round(rd);
    }
  }
  if (body.rentalMinDays !== undefined) {
    if (body.rentalMinDays === null || body.rentalMinDays === "") { out.rentalMinDays = null; }
    else {
      const rmd = Number(body.rentalMinDays);
      if (!Number.isFinite(rmd) || !Number.isInteger(rmd) || rmd < 1 || rmd > 365) return fail("rentalMinDays invalide (1–365)");
      out.rentalMinDays = rmd;
    }
  }
  if (body.rentalImages !== undefined) {
    if (body.rentalImages === null || (Array.isArray(body.rentalImages) && (body.rentalImages as unknown[]).length === 0)) {
      out.rentalImages = null;
    } else if (Array.isArray(body.rentalImages)) {
      const clean = (body.rentalImages as unknown[]).filter((u): u is string => typeof u === "string" && u.startsWith("/api/storage/")).slice(0, 20);
      out.rentalImages = clean.length ? JSON.stringify(clean) : null;
    }
  }
  return out;
}

function isUniquePlateViolation(err: unknown): boolean {
  // Drizzle wraps the pg error; the unique-violation code/constraint may live on the error or its cause
  const check = (e: unknown): boolean => {
    if (typeof e !== "object" || e === null) return false;
    const o = e as { code?: string; constraint?: string; constraint_name?: string; message?: string; cause?: unknown };
    if (o.constraint === "uq_dealer_stock_plate" || o.constraint_name === "uq_dealer_stock_plate") return true;
    if (typeof o.message === "string" && o.message.includes("uq_dealer_stock_plate")) return true;
    if (o.code === "23505" && typeof o.message === "string" && o.message.includes("dealer_stock")) return true;
    return check(o.cause);
  };
  return check(err);
}

// POST /dealers/:dealerId/stock — add a vehicle manually
router.post("/dealers/:dealerId/stock", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock"]);
  if (!dealer) return;
  const user = (req as AuthenticatedRequest).user;
  const body = validateStockBody(res, req.body ?? {}, false);
  if (!body) return;
  if (!body.make && !body.model && !body.plate && !body.vin) { res.status(400).json({ error: "Renseignez au moins la marque/modèle, la plaque ou le VIN" }); return; }
  if ((body.clientName != null || body.clientPhone != null || (body.commissionPercent !== undefined && body.commissionPercent !== null && body.commissionPercent !== "") || (body.forecourtFeeWeekly !== undefined && body.forecourtFeeWeekly !== null && body.forecourtFeeWeekly !== "")) && body.ownership !== "client") { res.status(400).json({ error: "Les informations client (nom, téléphone, commission, frais de parc) ne sont valables que pour un véhicule en dépôt-vente (ownership = client)" }); return; }
  const purchasePrice = (body.purchasePrice as number | null | undefined) ?? null;
  try {
    const row = await db.transaction(async (tx) => {
      const [inserted] = await tx.insert(dealerStockTable).values({
        dealerId: dealer.id,
        createdBy: user.id,
        ...(body as object),
      } as typeof dealerStockTable.$inferInsert).returning();
      // Auto-book the acquisition cost as a "vehicles" expense linked to this stock row
      if (purchasePrice != null && purchasePrice > 0) {
        const vehicleLabel = [body.make, body.model, body.year ? String(body.year) : null].filter(Boolean).join(" ") || (body.plate as string | null) || "Véhicule";
        await tx.insert(dealerExpensesTable).values({
          dealerId: dealer.id,
          category: "vehicles",
          label: `Achat ${vehicleLabel}`.slice(0, 200),
          amount: purchasePrice,
          date: new Date().toISOString().slice(0, 10),
          note: "__purchase__",
          stockId: inserted.id,
          createdBy: user.id,
        });
        await logFinanceAudit(tx, dealer.id, user, "created", "expense", inserted.id,
          `Dépense d'achat auto : ${vehicleLabel} — ${purchasePrice} XOF`);
      }
      return inserted;
    });
    res.status(201).json(row);
  } catch (err) {
    if (isUniquePlateViolation(err)) { res.status(409).json({ error: `Un véhicule avec la plaque ${body.plate} existe déjà dans le stock` }); return; }
    throw err;
  }
});

// PATCH /dealers/:dealerId/stock/:stockId — full edits require the 'stock' section
router.patch("/dealers/:dealerId/stock/:stockId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock"]);
  if (!dealer) return;
  const user = (req as AuthenticatedRequest).user;
  const stockId = Number(req.params.stockId);
  if (!Number.isInteger(stockId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const patch = validateStockBody(res, req.body ?? {}, true);
  if (!patch) return;
  if (!Object.keys(patch).length) { res.status(400).json({ error: "Nothing to update" }); return; }
  // A stock row may only be linked to a listing of the SAME dealer
  if (patch.listingId != null) {
    const [lst] = await db.select({ id: listingsTable.id, dealerId: listingsTable.dealerId })
      .from(listingsTable).where(eq(listingsTable.id, patch.listingId as number)).limit(1);
    if (!lst || lst.dealerId !== dealer.id) { res.status(400).json({ error: "Cette annonce n'appartient pas à votre concession" }); return; }
  }
  try {
    const [current] = await db.select({ status: dealerStockTable.status, listingId: dealerStockTable.listingId, ownership: dealerStockTable.ownership })
      .from(dealerStockTable)
      .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
    if (!current) { res.status(404).json({ error: "Stock item not found" }); return; }
    // clientName only makes sense on client-owned (dépôt-vente) rows
    const effectiveOwnership = (patch.ownership as string | undefined) ?? current.ownership;
    // A completed consignment sale carries a payout obligation to the client —
    // ownership cannot be reclassified until the sale is cancelled first.
    if (patch.ownership !== undefined && patch.ownership !== current.ownership && current.ownership === "client") {
      const [full] = await db.select({ status: dealerStockTable.status, saleCommission: dealerStockTable.saleCommission, clientSettledAt: dealerStockTable.clientSettledAt })
        .from(dealerStockTable)
        .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
      if (full && (full.status === "sold" || full.saleCommission != null || full.clientSettledAt != null)) {
        res.status(409).json({ error: "Ce véhicule en dépôt-vente a été vendu — annulez d'abord la vente avant de changer le propriétaire" });
        return;
      }
    }
    if (effectiveOwnership !== "client") {
      if (patch.clientName != null || patch.clientPhone != null || patch.commissionPercent != null || patch.forecourtFeeWeekly != null) { res.status(400).json({ error: "Les informations client (nom, téléphone, commission, frais de parc) ne sont valables que pour un véhicule en dépôt-vente (ownership = client)" }); return; }
      if (patch.ownership === "dealer" || current.ownership !== "client") {
        if (patch.ownership !== undefined) { patch.clientName = null; patch.clientPhone = null; patch.commissionPercent = null; patch.forecourtFeeWeekly = null; }
      }
    }
    // The weekly fee defines the client's payout deduction — frozen once the vehicle is sold
    if (patch.forecourtFeeWeekly !== undefined && current.ownership === "client" && current.status === "sold") {
      res.status(409).json({ error: "Le véhicule est vendu — les frais de parc ne peuvent plus être modifiés (annulez d'abord la vente)" });
      return;
    }
    // 'sold' is terminal while the linked listing is actually sold — prevents
    // un-selling the ledger out from under a completed sale.
    if (current.status === "sold" && patch.status !== undefined && patch.status !== "sold" && current.listingId != null) {
      const [lst] = await db.select({ status: listingsTable.status }).from(listingsTable)
        .where(eq(listingsTable.id, current.listingId)).limit(1);
      if (lst?.status === "sold") { res.status(409).json({ error: "Ce véhicule est lié à une annonce vendue — le statut ne peut pas être modifié" }); return; }
    }
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx.update(dealerStockTable)
        .set({ ...(patch as object), updatedAt: new Date() })
        .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id)))
        .returning();
      if (!updated) return null;
      // Keep the auto-created purchase expense in sync when purchasePrice changes
      if (patch.purchasePrice !== undefined) {
        const newPp = patch.purchasePrice as number | null;
        const [existingExp] = await tx.select({ id: dealerExpensesTable.id })
          .from(dealerExpensesTable)
          .where(and(
            eq(dealerExpensesTable.dealerId, dealer.id),
            eq(dealerExpensesTable.stockId, stockId),
            eq(dealerExpensesTable.note, "__purchase__"),
          )).limit(1);
        if (existingExp) {
          if (newPp == null || newPp <= 0) {
            await tx.delete(dealerExpensesTable).where(eq(dealerExpensesTable.id, existingExp.id));
          } else {
            await tx.update(dealerExpensesTable).set({ amount: newPp }).where(eq(dealerExpensesTable.id, existingExp.id));
          }
        } else if (newPp != null && newPp > 0) {
          const vehicleLabel = [updated.make, updated.model, updated.year ? String(updated.year) : null].filter(Boolean).join(" ") || updated.plate || "Véhicule";
          await tx.insert(dealerExpensesTable).values({
            dealerId: dealer.id,
            category: "vehicles",
            label: `Achat ${vehicleLabel}`.slice(0, 200),
            amount: newPp,
            date: new Date().toISOString().slice(0, 10),
            note: "__purchase__",
            stockId: updated.id,
            createdBy: user.id,
          });
        }
      }
      return updated;
    });
    if (!row) { res.status(404).json({ error: "Stock item not found" }); return; }
    res.json(row);
  } catch (err) {
    if (isUniquePlateViolation(err)) { res.status(409).json({ error: "Cette plaque est déjà utilisée par un autre véhicule du stock" }); return; }
    throw err;
  }
});

// GET /dealers/:dealerId/stock/:stockId/fee-payments — forecourt-fee statement for a client vehicle
router.get("/dealers/:dealerId/stock/:stockId/fee-payments", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "compta"]);
  if (!dealer) return;
  const stockId = Number(req.params.stockId);
  if (!Number.isInteger(stockId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(dealerStockTable)
    .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Stock item not found" }); return; }
  const payments = await db.select().from(dealerStockFeePaymentsTable)
    .where(and(eq(dealerStockFeePaymentsTable.dealerId, dealer.id), eq(dealerStockFeePaymentsTable.stockId, stockId)))
    .orderBy(desc(dealerStockFeePaymentsTable.paidDate), desc(dealerStockFeePaymentsTable.id));
  const paid = payments.reduce((a, pmt) => a + pmt.amount, 0);
  const fee = computeFeeAccrual(row, paid);
  res.json({ payments, summary: fee });
});

// POST /dealers/:dealerId/stock/:stockId/fee-payments — record a weekly forecourt-fee payment
router.post("/dealers/:dealerId/stock/:stockId/fee-payments", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "compta"]);
  if (!dealer) return;
  const stockId = Number(req.params.stockId);
  if (!Number.isInteger(stockId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(dealerStockTable)
    .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Stock item not found" }); return; }
  if (row.ownership !== "client") { res.status(400).json({ error: "Les frais de parc ne concernent que les véhicules en dépôt-vente" }); return; }
  if (row.clientSettledAt != null) { res.status(409).json({ error: "Le reversement au client a déjà été réglé — le solde des frais de parc est figé" }); return; }
  const amt = Number((req.body ?? {}).amount);
  if (!Number.isFinite(amt) || !Number.isInteger(amt) || amt <= 0 || amt > 1_000_000_000) { res.status(400).json({ error: "Montant invalide" }); return; }
  const dateStr = typeof (req.body ?? {}).date === "string" && /^\d{4}-\d{2}-\d{2}$/.test((req.body as any).date) ? (req.body as any).date : new Date().toISOString().slice(0, 10);
  const note = normStr((req.body ?? {}).note, 300);
  const method = (req.body ?? {}).method === "mobile_money" ? "mobile_money" : "cash";
  const user = (req as AuthenticatedRequest).user;
  const [inserted] = await db.insert(dealerStockFeePaymentsTable).values({
    dealerId: dealer.id, stockId, amount: amt, paidDate: dateStr, method, note: note ?? null, createdBy: user.id,
  }).returning();
  await logFinanceAudit(db, dealer.id, user, "created", "stock", stockId,
    `Frais de parc encaissés : ${amt} XOF (${method === "mobile_money" ? "mobile money" : "espèces"})${row.clientName ? ` — client ${row.clientName}` : ""} (${dateStr})${note ? ` — ${note}` : ""}`);
  res.status(201).json(inserted);
});

// POST /dealers/:dealerId/stock/:stockId/settle-client — mark the dépôt-vente payout as paid
// to the vehicle's owner. Accounting operation: compta permission, journaled, one-way.
router.post("/dealers/:dealerId/stock/:stockId/settle-client", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["compta"]);
  if (!dealer) return;
  const stockId = Number(req.params.stockId);
  if (!Number.isInteger(stockId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const user = (req as AuthenticatedRequest).user;
  const result = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(dealerStockTable)
      .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id)))
      .limit(1).for("update");
    if (!row) return { code: 404 as const };
    if (row.ownership !== "client") return { code: 400 as const, msg: "Ce véhicule n'est pas en dépôt-vente" };
    if (row.status !== "sold" || row.saleCommission == null) return { code: 409 as const, msg: "Le véhicule n'a pas encore été vendu avec une commission enregistrée" };
    if (row.clientSettledAt) return { code: 409 as const, msg: "Le reversement au client a déjà été enregistré" };
    const [feePaidRow] = await tx.select({ total: sum(dealerStockFeePaymentsTable.amount).mapWith(Number) })
      .from(dealerStockFeePaymentsTable)
      .where(and(eq(dealerStockFeePaymentsTable.dealerId, dealer.id), eq(dealerStockFeePaymentsTable.stockId, stockId)));
    const fee = computeFeeAccrual(row, feePaidRow?.total ?? 0);
    const [updated] = await tx.update(dealerStockTable)
      .set({ clientSettledAt: new Date(), clientSettledBy: user.id, updatedAt: new Date() })
      .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id)))
      .returning();
    await logFinanceAudit(tx, dealer.id, user, "updated", "stock", stockId,
      `Dépôt-vente réglé : reversement${row.clientDeclaredPrice != null ? ` de ${Math.max(0, row.clientDeclaredPrice - row.saleCommission! - fee.balance)} XOF` : ""} au client${row.clientName ? ` ${row.clientName}` : ""} enregistré (prix annoncé ${row.clientDeclaredPrice != null ? row.clientDeclaredPrice + " XOF, " : ""}commission concession ${row.saleCommission} XOF conservée${fee.balance > 0 ? `, frais de parc impayés déduits ${fee.balance} XOF` : ""})`);
    return { code: 200 as const, row: { ...updated, feeBalanceDeducted: fee.balance } };
  });
  if (result.code !== 200) { res.status(result.code).json({ error: "msg" in result ? result.msg : "Stock item not found" }); return; }
  res.json(result.row);
});

// POST /dealers/:dealerId/stock/:stockId/link — marry a stock row up to a listing.
// Narrow operation allowed to 'annonces' staff too (they create the listings).
// Conditional update: never relinks a row that has already been sold.
router.post("/dealers/:dealerId/stock/:stockId/link", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock", "annonces"]);
  if (!dealer) return;
  const stockId = Number(req.params.stockId);
  const listingId = Number((req.body ?? {}).listingId);
  if (!Number.isInteger(stockId) || !Number.isInteger(listingId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [lst] = await db.select({ id: listingsTable.id, dealerId: listingsTable.dealerId })
    .from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!lst || lst.dealerId !== dealer.id) { res.status(400).json({ error: "Cette annonce n'appartient pas à votre concession" }); return; }
  const [row] = await db.update(dealerStockTable)
    .set({ listingId, status: "listed", updatedAt: new Date() })
    .where(and(
      eq(dealerStockTable.id, stockId),
      eq(dealerStockTable.dealerId, dealer.id),
      ne(dealerStockTable.status, "sold"),
    ))
    .returning();
  if (!row) { res.status(409).json({ error: "Véhicule introuvable ou déjà vendu" }); return; }
  res.json(row);
});

// DELETE /dealers/:dealerId/stock/:stockId
router.delete("/dealers/:dealerId/stock/:stockId", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock"]);
  if (!dealer) return;
  const stockId = Number(req.params.stockId);
  if (!Number.isInteger(stockId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.delete(dealerStockTable)
    .where(and(eq(dealerStockTable.id, stockId), eq(dealerStockTable.dealerId, dealer.id)))
    .returning();
  if (!row) { res.status(404).json({ error: "Stock item not found" }); return; }
  res.json({ ok: true });
});

// POST /dealers/:dealerId/stock/import?purpose=sale|rental — Excel (.xlsx/.xls/.csv) upload
router.post("/dealers/:dealerId/stock/import", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req as AuthenticatedRequest, res, ["stock"]);
  if (!dealer) return;
  const user = (req as AuthenticatedRequest).user;
  const purpose = stockPurposeParam(req);
  if (!purpose) { res.status(400).json({ error: "purpose requis (sale|rental)" }); return; }

  const declaredLen = Number(req.headers["content-length"] ?? 0);
  if (declaredLen > 5.5 * 1024 * 1024) { res.status(400).json({ error: "Fichier trop volumineux (max 5 Mo)" }); return; }
  let buf: Buffer;
  try {
    buf = await extractMultipartBinary(req, 5 * 1024 * 1024);
  } catch (err) {
    const msg = err instanceof Error && err.message === "FILE_TOO_LARGE" ? "Fichier trop volumineux (max 5 Mo)" : "Fichier manquant ou envoi invalide";
    res.status(400).json({ error: msg });
    return;
  }

  let rawRows: Record<string, unknown>[];
  try {
    const wb = XLSX.read(buf, { type: "buffer", sheetRows: 2002, dense: true });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) { res.status(400).json({ error: "Le fichier ne contient aucune feuille" }); return; }
    rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
  } catch {
    res.status(400).json({ error: "Impossible de lire le fichier — utilisez un fichier Excel (.xlsx) ou CSV" });
    return;
  }
  if (rawRows.length === 0) { res.status(400).json({ error: "Le fichier est vide (aucune ligne sous les en-têtes)" }); return; }
  if (rawRows.length > 2000) { res.status(400).json({ error: "Maximum 2000 lignes par import" }); return; }

  let inserted = 0, updated = 0, skipped = 0;
  const errors: string[] = [];
  await db.transaction(async (tx) => {
    for (let i = 0; i < rawRows.length; i++) {
      const parsed = parseStockRow(rawRows[i]);
      const line = i + 2; // 1-based + header row
      if (!parsed.plate && !parsed.vin && !parsed.make && !parsed.model) { skipped++; continue; }
      if (!parsed.plate) {
        errors.push(`Ligne ${line} : immatriculation manquante`);
        skipped++;
        continue;
      }
      const [existing] = await tx.select({ id: dealerStockTable.id, status: dealerStockTable.status, purpose: dealerStockTable.purpose }).from(dealerStockTable)
        .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.plate, parsed.plate))).limit(1);
      const fields = {
        purpose,
        vin: parsed.vin, make: parsed.make, model: parsed.model, year: parsed.year,
        color: parsed.color, condition: parsed.condition, mileage: parsed.mileage,
        price: parsed.price, dailyRate: parsed.dailyRate, note: parsed.note,
        features: parsed.features != null ? JSON.stringify(parsed.features) : null,
        // Only touch ownership when the column is present in the file
        ...(parsed.ownershipRaw != null || parsed.clientName != null
          ? { ownership: parsed.ownership ?? "dealer",
              clientName: parsed.ownership === "client" ? parsed.clientName : null,
              clientPhone: parsed.ownership === "client" ? parsed.clientPhone : null,
              forecourtFeeWeekly: parsed.ownership === "client" ? parsed.forecourtFeeWeekly : null,
              commissionPercent: parsed.ownership === "client" ? parsed.commissionPercent : null }
          : {}),
        // Only touch purchasePrice when the column is present in the file
        ...(parsed.purchasePriceSeen ? { purchasePrice: parsed.purchasePrice } : {}),
      };
      if (parsed.ownershipRaw != null && parsed.ownership == null) {
        errors.push(`Ligne ${line} : propriétaire « ${parsed.ownershipRaw} » non reconnu (Concession ou Client)`);
        skipped++;
        continue;
      }
      if ((parsed.clientName != null || parsed.clientPhone != null || parsed.commissionPercentRaw != null) && parsed.ownership !== "client") {
        errors.push(`Ligne ${line} : des informations client (nom, téléphone ou commission) sont indiquées mais la colonne Propriétaire n'est pas « Client »`);
        skipped++;
        continue;
      }
      if (parsed.commissionPercentRaw != null && parsed.commissionPercent == null) {
        errors.push(`Ligne ${line} : commission « ${parsed.commissionPercentRaw} » invalide (pourcentage entre 0 et 100)`);
        skipped++;
        continue;
      }
      if (existing && existing.purpose !== purpose) {
        errors.push(`Ligne ${line} : la plaque ${parsed.plate} est déjà dans le stock ${existing.purpose === "rental" ? "location" : "vente"} — retirez-la d'abord pour la déplacer`);
        skipped++;
        continue;
      }
      if (existing) {
        // Re-importing a sold plate = the vehicle was re-acquired: back in stock, unlinked
        const restock = existing.status === "sold" ? { status: "in_stock" as const, listingId: null } : {};
        await tx.update(dealerStockTable).set({ ...fields, ...restock, updatedAt: new Date() }).where(eq(dealerStockTable.id, existing.id));
        // Sync the __purchase__ expense when purchase price column is present
        if (parsed.purchasePriceSeen) {
          const newPp = parsed.purchasePrice;
          const [existingExp] = await tx.select({ id: dealerExpensesTable.id })
            .from(dealerExpensesTable)
            .where(and(eq(dealerExpensesTable.dealerId, dealer.id), eq(dealerExpensesTable.stockId, existing.id), eq(dealerExpensesTable.note, "__purchase__")))
            .limit(1);
          if (existingExp) {
            if (newPp == null || newPp === 0) {
              await tx.delete(dealerExpensesTable).where(eq(dealerExpensesTable.id, existingExp.id));
            } else {
              await tx.update(dealerExpensesTable).set({ amount: newPp }).where(eq(dealerExpensesTable.id, existingExp.id));
            }
          } else if (newPp != null && newPp > 0) {
            const vLabel = [parsed.make, parsed.model, parsed.plate].filter(Boolean).join(' ');
            await tx.insert(dealerExpensesTable).values({
              dealerId: dealer.id, category: "vehicles",
              label: `Achat ${vLabel}`.slice(0, 200),
              amount: newPp, date: new Date().toISOString().slice(0, 10),
              note: "__purchase__", stockId: existing.id, createdBy: user.id,
            });
          }
        }
        updated++;
      } else {
        const [inserted_row] = await tx.insert(dealerStockTable)
          .values({ dealerId: dealer.id, plate: parsed.plate, createdBy: user.id, ...fields })
          .returning({ id: dealerStockTable.id });
        // Auto-book acquisition expense when purchase price is provided
        if (parsed.purchasePriceSeen && parsed.purchasePrice != null && parsed.purchasePrice > 0) {
          const vLabel = [parsed.make, parsed.model, parsed.plate].filter(Boolean).join(' ');
          await tx.insert(dealerExpensesTable).values({
            dealerId: dealer.id, category: "vehicles",
            label: `Achat ${vLabel}`.slice(0, 200),
            amount: parsed.purchasePrice, date: new Date().toISOString().slice(0, 10),
            note: "__purchase__", stockId: inserted_row.id, createdBy: user.id,
          });
        }
        inserted++;
      }
    }
    await logFinanceAudit(tx, dealer.id, user, "imported", "stock", null,
      `Import stock ${purpose === "rental" ? "location" : "vente"} : ${inserted} ajouté(s), ${updated} mis à jour, ${skipped} ignoré(s)`);
  });
  res.json({ inserted, updated, skipped, errors: errors.slice(0, 50) });
});



// ── Remote (WhatsApp) buyer signature requests ────────────────────────────────
// The dealer creates a request with a snapshot of the consent document; the buyer
// receives a public signing link (sent via WhatsApp), draws a signature on the
// public page, and the dealer's dialog polls until it is returned.

// Signing links are bearer URLs: they expire after 7 days to limit exposure if forwarded or logged.
const SIGN_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Server-side binding: if archived content embeds a remotely-collected signature PNG,
// the text must be EXACTLY the snapshot the buyer signed, plus only signature markers
// and the electronic-signature stamp line. Prevents a privileged caller from
// presenting altered text as remotely signed.
const SIG_MARKER_RE = /\[\[SIGNATURE:[^\]]*?:(data:image\/png;base64,[A-Za-z0-9+/=]+)\]\]/g;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Match a buyer to an AutoMoto account by phone using deterministic canonical forms
// only: the full digit string as given (international) or with the Côte d'Ivoire
// country code prepended (local format). Never suffix-match — different country
// codes can share trailing digits, which would deliver the document to a stranger.
async function findUserByPhone(phone: string): Promise<{ id: number; name: string | null } | null> {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2); // international 00 prefix
  if (d.length < 8) return null;
  const variants = [...new Set([d, d.startsWith("225") ? d : `225${d}`])];
  const rows = await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable)
    .where(inArray(sql`regexp_replace(${usersTable.phone}, '[^0-9]', '', 'g')`, variants))
    .limit(2);
  // Ambiguous match (should not happen with unique phones) → refuse rather than guess
  return rows.length === 1 ? rows[0] : null;
}
// Digest of the DECODED bytes: Base64 has non-canonical representations (padding,
// alternate final chars) that decode to the same image, so string comparison of
// data URLs is bypassable — byte-hash comparison is the durable control.
function pngDigest(dataUrl: string): string | null {
  const b64 = dataUrl.slice("data:image/png;base64,".length);
  const bytes = Buffer.from(b64, "base64");
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_MAGIC)) return null;
  return createHash("sha256").update(bytes).digest("hex");
}
async function checkRemoteSignatureBinding(
  dealerId: number, content: string,
  target: { saleKind: "listing" | "manual"; saleId: number; kind: string },
): Promise<string | null> {
  const pngs = [...content.matchAll(SIG_MARKER_RE)].map(m => m[1]);
  if (!pngs.length) return null;
  const embeddedDigests = new Set(pngs.map(pngDigest).filter((d): d is string => d !== null));
  if (!embeddedDigests.size) return null;
  const candidates = await db.select({
    content: saleSignatureRequestsTable.content,
    signature: saleSignatureRequestsTable.signature,
    saleKind: saleSignatureRequestsTable.saleKind,
    saleId: saleSignatureRequestsTable.saleId,
    docKind: saleSignatureRequestsTable.docKind,
  })
    .from(saleSignatureRequestsTable)
    .where(and(
      eq(saleSignatureRequestsTable.dealerId, dealerId),
      eq(saleSignatureRequestsTable.status, "signed"),
    ));
  const signedReqs = candidates.filter(r => r.signature && embeddedDigests.has(pngDigest(r.signature) ?? ""));
  for (const reqRow of signedReqs) {
    // Target binding: the buyer signed a consent for ONE specific sale — the
    // signature cannot be archived under another sale or as another document kind.
    if (target.kind !== reqRow.docKind) {
      return "Cette signature à distance a été donnée pour un autre type de document";
    }
    if (reqRow.saleKind !== target.saleKind || reqRow.saleId !== target.saleId) {
      return "Cette signature à distance appartient à une autre vente";
    }
    if (!content.startsWith(reqRow.content)) {
      return "Le texte du document ne correspond pas exactement à la version signée à distance par l'acheteur";
    }
    const tail = content.slice(reqRow.content.length).split("\n");
    const ok = tail.every(line => {
      const t = line.trim();
      return t === "" || /^\[\[SIGNATURE:[^\]]*?:data:image\/png;base64,[A-Za-z0-9+/=]+\]\]$/.test(t)
        || /^Document signé électroniquement le .{1,80} via AutoMoto\.$/.test(t);
    });
    if (!ok) return "Du texte a été ajouté après la version signée à distance par l'acheteur";
  }
  return null;
}

const signSubmitRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `sign:ip:${ipKeyGenerator(req.ip ?? "")}`,
  handler: (_req, res) => { res.status(429).json({ error: "Trop de tentatives. Réessayez plus tard." }); },
});

// POST /dealers/:dealerId/signature-requests — create a signing link (compta staff only)
router.post("/dealers/:dealerId/signature-requests", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const { content, buyerName, buyerPhone, saleKind, saleId, docKind, channel } = req.body ?? {};
  if (typeof content !== "string" || !content.trim() || content.length > 400_000) { res.status(400).json({ error: "Invalid content" }); return; }
  if (saleKind !== "listing" && saleKind !== "manual") { res.status(400).json({ error: "Invalid saleKind" }); return; }
  if (!Number.isInteger(saleId)) { res.status(400).json({ error: "Invalid saleId" }); return; }
  const dk = docKind === "invoice" ? "invoice" : "consent";
  const ch = channel === "inapp" ? "inapp" : "whatsapp";
  let recipientUserId: number | null = null;
  if (ch === "inapp") {
    // "Send on AutoMoto" requires the buyer to have an account, matched by phone
    const buyerUser = await findUserByPhone(typeof buyerPhone === "string" ? buyerPhone : "");
    if (!buyerUser) { res.status(404).json({ error: "Aucun compte AutoMoto trouvé avec ce numéro. Utilisez WhatsApp ou l'impression." }); return; }
    recipientUserId = buyerUser.id;
  }
  const user = (req as AuthenticatedRequest).user;
  const token = randomBytes(24).toString("hex");
  const [row] = await db.insert(saleSignatureRequestsTable).values({
    dealerId: dealer.id,
    token,
    // Anti-forgery: a remote-signed snapshot must not carry marker lookalikes either
    content: content.replace(/\[\[SIGNATURE:/g, "[[SIGNATURE :"),
    saleKind,
    saleId,
    docKind: dk,
    channel: ch,
    recipientUserId,
    buyerName: typeof buyerName === "string" && buyerName.trim() ? buyerName.trim().slice(0, 120) : null,
    buyerPhone: typeof buyerPhone === "string" && buyerPhone.trim() ? buyerPhone.trim().slice(0, 30) : null,
    createdBy: user.id,
  }).returning();
  if (ch === "inapp" && recipientUserId) {
    const [d] = await db.select({ name: dealersTable.name }).from(dealersTable).where(eq(dealersTable.id, dealer.id)).limit(1);
    await createNotification({
      userId: recipientUserId,
      type: "system",
      title: dk === "invoice" ? "Facture à signer" : "Décharge à signer",
      body: `${d?.name ?? "Un concessionnaire"} vous demande de signer ${dk === "invoice" ? "une facture" : "une décharge"} électroniquement.`,
      url: `/signer/${row.token}`,
    });
  }
  res.status(201).json({ token: row.token, id: row.id, channel: ch });
});

// GET /dealers/:dealerId/buyer-account?phone= — does the buyer have an AutoMoto account?
router.get("/dealers/:dealerId/buyer-account", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const found = await findUserByPhone(String(req.query.phone ?? ""));
  // The account holder's name is returned so the accounts person can compare it
  // with the buyer's ID document before sending (compta-gated route).
  res.json({ exists: !!found, name: found?.name ?? null });
});

// GET /dealers/:dealerId/signature-requests — recent requests (compta staff only)
router.get("/dealers/:dealerId/signature-requests", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const rows = await db.select().from(saleSignatureRequestsTable)
    .where(eq(saleSignatureRequestsTable.dealerId, dealer.id))
    .orderBy(desc(saleSignatureRequestsTable.createdAt)).limit(20);
  res.json(rows.map(r => ({
    id: r.id,
    token: r.token,
    buyerName: r.buyerName,
    buyerPhone: r.buyerPhone,
    docKind: r.docKind,
    channel: r.channel,
    saleKind: r.saleKind,
    saleId: r.saleId,
    // A pending link past its TTL is reported as expired (the public routes reject it too)
    status: r.status === "pending" && Date.now() - new Date(r.createdAt).getTime() > SIGN_LINK_TTL_MS ? "expired" : r.status,
    createdAt: r.createdAt,
    signedAt: r.signedAt,
  })));
});

// DELETE /dealers/:dealerId/signature-requests/:token — cancel a pending link (compta staff only)
// Cancellation is one-way and only possible while pending: a signed request is immutable.
router.delete("/dealers/:dealerId/signature-requests/:token", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const [row] = await db.update(saleSignatureRequestsTable)
    .set({ status: "cancelled" })
    .where(and(
      eq(saleSignatureRequestsTable.token, String(req.params.token)),
      eq(saleSignatureRequestsTable.dealerId, dealer.id),
      eq(saleSignatureRequestsTable.status, "pending"),
    ))
    .returning({ id: saleSignatureRequestsTable.id });
  if (!row) { res.status(409).json({ error: "Introuvable ou déjà signée/annulée" }); return; }
  res.json({ ok: true });
});

// GET /dealers/:dealerId/signature-requests/:token — dealer-side polling
router.get("/dealers/:dealerId/signature-requests/:token", requireAuth, async (req, res): Promise<void> => {
  const dealer = await loadDealerForSection(req, res, ["compta"]);
  if (!dealer) return;
  const [row] = await db.select().from(saleSignatureRequestsTable)
    .where(and(eq(saleSignatureRequestsTable.token, String(req.params.token)), eq(saleSignatureRequestsTable.dealerId, dealer.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ status: row.status, signature: row.status === "signed" ? row.signature : null, content: row.status === "signed" ? row.content : null, signedAt: row.signedAt, buyerName: row.buyerName });
});

// GET /sign/:token — public: what the buyer sees on the signing page
router.get("/sign/:token", async (req, res): Promise<void> => {
  const [row] = await db.select().from(saleSignatureRequestsTable)
    .where(eq(saleSignatureRequestsTable.token, String(req.params.token))).limit(1);
  if (!row) { res.status(404).json({ error: "Lien de signature introuvable ou expiré" }); return; }
  if (row.status === "cancelled" || Date.now() - new Date(row.createdAt).getTime() > SIGN_LINK_TTL_MS) {
    res.status(410).json({ error: "Ce lien de signature a expiré. Demandez un nouveau lien au vendeur." }); return;
  }
  const [dealer] = await db.select({ name: dealersTable.name, logoUrl: dealersTable.logoUrl, address: dealersTable.address, city: dealersTable.city })
    .from(dealersTable).where(eq(dealersTable.id, row.dealerId)).limit(1);
  res.json({
    status: row.status,
    signedAt: row.signedAt,
    buyerName: row.buyerName,
    content: row.content,
    dealer: dealer ? { name: dealer.name, logoUrl: dealer.logoUrl, address: [dealer.address, dealer.city].filter(Boolean).join(", ") } : null,
  });
});

// POST /sign/:token — public: the buyer submits their drawn signature (one-shot)
router.post("/sign/:token", signSubmitRateLimit, async (req, res): Promise<void> => {
  const { signature } = req.body ?? {};
  if (typeof signature !== "string" || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signature) || signature.length > 300_000
      || pngDigest(signature) === null) {
    res.status(400).json({ error: "Signature invalide" }); return;
  }
  const [row] = await db.update(saleSignatureRequestsTable)
    .set({ status: "signed", signature, signedAt: new Date() })
    .where(and(
      eq(saleSignatureRequestsTable.token, String(req.params.token)),
      eq(saleSignatureRequestsTable.status, "pending"),
      gte(saleSignatureRequestsTable.createdAt, new Date(Date.now() - SIGN_LINK_TTL_MS)),
    ))
    .returning({ id: saleSignatureRequestsTable.id, createdBy: saleSignatureRequestsTable.createdBy, buyerName: saleSignatureRequestsTable.buyerName, docKind: saleSignatureRequestsTable.docKind, dealerId: saleSignatureRequestsTable.dealerId });
  if (!row) { res.status(409).json({ error: "Ce document a déjà été signé ou le lien est invalide" }); return; }
  // Tell the dealer-side sender the document is now signed (in-app notification)
  if (row.createdBy != null) {
    await createNotification({
      userId: row.createdBy,
      type: "system",
      title: row.docKind === "invoice" ? "Facture signée" : "Décharge signée",
      body: `${row.buyerName || "L'acheteur"} a signé le document. Retrouvez-le dans Comptes → Ventes → Documents.`,
      url: "/dealer/dashboard?section=compta",
    });
  }
  res.json({ ok: true });
});

// GET /me/signature-requests — documents awaiting the logged-in buyer's signature
router.get("/me/signature-requests", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const rows = await db.select({
    id: saleSignatureRequestsTable.id,
    token: saleSignatureRequestsTable.token,
    docKind: saleSignatureRequestsTable.docKind,
    status: saleSignatureRequestsTable.status,
    createdAt: saleSignatureRequestsTable.createdAt,
    signedAt: saleSignatureRequestsTable.signedAt,
    dealerName: dealersTable.name,
  }).from(saleSignatureRequestsTable)
    .leftJoin(dealersTable, eq(saleSignatureRequestsTable.dealerId, dealersTable.id))
    .where(eq(saleSignatureRequestsTable.recipientUserId, user.id))
    .orderBy(desc(saleSignatureRequestsTable.createdAt)).limit(20);
  res.json(rows.map(r => ({
    ...r,
    status: r.status === "pending" && Date.now() - new Date(r.createdAt).getTime() > SIGN_LINK_TTL_MS ? "expired" : r.status,
  })));
});

export default router;
