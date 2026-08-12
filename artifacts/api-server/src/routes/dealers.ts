import { Router, type IRouter } from "express";
import { eq, and, ne, desc, count, avg, sum, inArray } from "drizzle-orm";
import { db, dealersTable, listingsTable, dealerStaffTable, usersTable, dealerReviewsTable, dealerCustomPagesTable } from "@workspace/db";
import { CreateDealerBody, UpdateDealerBody, AddDealerStaffBody } from "@workspace/api-zod";
import { requireAuth, requireAdmin, AuthenticatedRequest } from "../middlewares/auth";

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

async function generateUniqueSlug(name: string, city?: string | null, excludeId?: number): Promise<string> {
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
    const dealers = await db
      .select({ id: dealersTable.id, name: dealersTable.name, slug: dealersTable.slug, displayOptions: dealersTable.displayOptions })
      .from(dealersTable)
      .where(eq(dealersTable.status, "approved"));

    const guides: any[] = [];
    for (const dealer of dealers) {
      try {
        const opts = JSON.parse(dealer.displayOptions ?? "{}");
        const posts: any[] = Array.isArray(opts.guidePosts) ? opts.guidePosts : [];
        for (const post of posts) {
          if (!post?.id || !post?.title) continue;
          guides.push({
            id: post.id,
            title: post.title,
            intro: post.intro ?? null,
            coverImage: post.coverImage ?? null,
            createdAt: post.createdAt ?? null,
            dealerId: dealer.id,
            dealerName: dealer.name,
            dealerSlug: dealer.slug,
          });
        }
      } catch { /* skip malformed displayOptions */ }
    }

    guides.sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
    res.json(guides.slice(0, limit));
  } catch (err) {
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

  if (!dealer) { res.status(404).json({ error: "No dealership found for this account" }); return; }
  res.json(await formatDealerFull(dealer));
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
    db.select().from(dealersTable).where(where).orderBy(desc(dealersTable.createdAt)).limit(limit).offset(offset),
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

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (dealer.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  const [updated] = await db.update(dealersTable).set(parsed.data).where(eq(dealersTable.id, dealerId)).returning();
  res.json(await formatDealerFull(updated));
});

// GET /dealers/:id/reviews
router.get("/dealers/:dealerId/reviews", async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const reviews = await db
    .select({
      id: dealerReviewsTable.id,
      rating: dealerReviewsTable.rating,
      comment: dealerReviewsTable.comment,
      createdAt: dealerReviewsTable.createdAt,
      userId: dealerReviewsTable.userId,
      userName: usersTable.name,
    })
    .from(dealerReviewsTable)
    .innerJoin(usersTable, eq(dealerReviewsTable.userId, usersTable.id))
    .where(eq(dealerReviewsTable.dealerId, dealerId))
    .orderBy(desc(dealerReviewsTable.createdAt));

  const rating = await getDealerRating(dealerId);
  res.json({ items: reviews, ...rating });
});

// POST /dealers/:id/reviews (upsert — one review per user)
router.post("/dealers/:dealerId/reviews", requireAuth, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId), 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const { rating, comment } = req.body;
  if (typeof rating !== "number" || rating < 1 || rating > 5) {
    res.status(400).json({ error: "rating must be an integer between 1 and 5" }); return;
  }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select({ id: dealersTable.id, userId: dealersTable.userId }).from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (dealer.userId === user.id) { res.status(403).json({ error: "Dealers cannot review themselves" }); return; }

  await db
    .insert(dealerReviewsTable)
    .values({ dealerId, userId: user.id, rating: Math.round(rating), comment: comment ?? null })
    .onConflictDoUpdate({
      target: [dealerReviewsTable.dealerId, dealerReviewsTable.userId],
      set: { rating: Math.round(rating), comment: comment ?? null },
    });

  const updated = await getDealerRating(dealerId);
  res.status(201).json(updated);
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

// DELETE /dealers/:id/reviews/:reviewId  (admin only)
router.delete("/dealers/:dealerId/reviews/:reviewId", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const dealerId = parseInt(String(req.params.dealerId), 10);
  const reviewId = parseInt(String(req.params.reviewId), 10);
  if (isNaN(dealerId) || isNaN(reviewId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [existing] = await db.select({ id: dealerReviewsTable.id }).from(dealerReviewsTable)
    .where(and(eq(dealerReviewsTable.id, reviewId), eq(dealerReviewsTable.dealerId, dealerId))).limit(1);
  if (!existing) { res.status(404).json({ error: "Review not found" }); return; }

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

  const [listings, [{ cnt }]] = await Promise.all([
    db.select().from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live"))).orderBy(desc(listingsTable.createdAt)).limit(limit).offset(offset),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live"))),
  ]);

  res.json({ items: listings, total: Number(cnt), page, limit });
});

// GET /dealers/:id/stats
router.get("/dealers/:dealerId/stats", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const [all, live, pending, rejected, views] = await Promise.all([
    db.select({ cnt: count() }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId)),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "live"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "pending"))),
    db.select({ cnt: count() }).from(listingsTable).where(and(eq(listingsTable.dealerId, dealerId), eq(listingsTable.status, "rejected"))),
    db.select({ total: sum(listingsTable.views) }).from(listingsTable).where(eq(listingsTable.dealerId, dealerId)),
  ]);

  res.json({
    totalListings: Number(all[0].cnt),
    liveListings: Number(live[0].cnt),
    pendingListings: Number(pending[0].cnt),
    rejectedListings: Number(rejected[0].cnt),
    totalViews: Number(views[0].total ?? 0),
  });
});

// POST /dealers/:id/staff
router.post("/dealers/:dealerId/staff", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.dealerId) ? req.params.dealerId[0] : req.params.dealerId;
  const dealerId = parseInt(raw, 10);
  if (isNaN(dealerId)) { res.status(400).json({ error: "Invalid dealerId" }); return; }

  const parsed = AddDealerStaffBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.id, dealerId)).limit(1);
  if (!dealer) { res.status(404).json({ error: "Dealer not found" }); return; }
  if (dealer.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  // Find user by phone
  const [targetUser] = await db.select().from(usersTable).where(eq(usersTable.phone, parsed.data.phone)).limit(1);
  if (!targetUser) { res.status(404).json({ error: "User not found with that phone number" }); return; }

  const [staff] = await db.insert(dealerStaffTable).values({
    dealerId,
    userId: targetUser.id,
    role: parsed.data.role,
  }).returning();

  res.status(201).json({
    ...staff,
    user: { id: targetUser.id, name: targetUser.name, phone: targetUser.phone },
  });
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
  if (dealer.userId !== user.id && user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }

  await db.delete(dealerStaffTable).where(and(eq(dealerStaffTable.id, staffId), eq(dealerStaffTable.dealerId, dealerId)));
  res.json({ success: true });
});

// ── Custom pages ──────────────────────────────────────────────────────────────

// GET /dealers/my/pages — authenticated dealer (MUST be before /:dealerId/pages)
router.get("/dealers/my/pages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.userId, user.id)).limit(1);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
  const pages = await db.select().from(dealerCustomPagesTable)
    .where(eq(dealerCustomPagesTable.dealerId, dealer.id))
    .orderBy(dealerCustomPagesTable.sortOrder, dealerCustomPagesTable.createdAt);
  res.json(pages);
});

// POST /dealers/my/pages — create page
router.post("/dealers/my/pages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.userId, user.id)).limit(1);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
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
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.userId, user.id)).limit(1);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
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
  const [dealer] = await db.select().from(dealersTable).where(eq(dealersTable.userId, user.id)).limit(1);
  if (!dealer) { res.status(404).json({ error: "No dealership found" }); return; }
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

export default router;
