/**
 * @module routes/sellerRatings
 *
 * Star-rating endpoints for private sellers.
 *
 * POST /seller-ratings      — create a rating (auth required)
 * GET  /users/:userId/ratings — public: return all ratings + aggregates
 */
import { Router, type IRouter } from "express";
import { db, sellerRatingsTable, usersTable } from "@workspace/db";
import { eq, avg, count, desc } from "drizzle-orm";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import type { Request, Response } from "express";

const router: IRouter = Router();

// ── POST /seller-ratings ─────────────────────────────────────────────────────
router.post(
  "/seller-ratings",
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;
    const { sellerId, listingId, rating, comment } = req.body as {
      sellerId?: unknown;
      listingId?: unknown;
      rating?: unknown;
      comment?: unknown;
    };

    // Validate sellerId
    const sellerIdNum = Number(sellerId);
    if (!sellerId || !Number.isInteger(sellerIdNum) || sellerIdNum <= 0) {
      res.status(400).json({ error: "sellerId requis et doit être un entier positif" });
      return;
    }

    // Cannot rate yourself
    if (sellerIdNum === user.id) {
      res.status(400).json({ error: "Vous ne pouvez pas vous noter vous-même" });
      return;
    }

    // Validate rating
    const ratingNum = Number(rating);
    if (!rating || !Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      res.status(400).json({ error: "La note doit être un entier entre 1 et 5" });
      return;
    }

    const listingIdNum = listingId ? Number(listingId) : null;
    if (listingId && (!Number.isInteger(listingIdNum) || (listingIdNum as number) <= 0)) {
      res.status(400).json({ error: "listingId invalide" });
      return;
    }

    // Verify seller exists
    const [seller] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.id, sellerIdNum));
    if (!seller) {
      res.status(404).json({ error: "Vendeur introuvable" });
      return;
    }

    try {
      const [created] = await db
        .insert(sellerRatingsTable)
        .values({
          sellerId: sellerIdNum,
          buyerId:  user.id,
          listingId: listingIdNum ?? undefined,
          rating:   ratingNum,
          comment:  comment ? String(comment).trim() || null : null,
        })
        .onConflictDoUpdate({
          target: [
            sellerRatingsTable.sellerId,
            sellerRatingsTable.buyerId,
            sellerRatingsTable.listingId,
          ],
          set: {
            rating:  ratingNum,
            comment: comment ? String(comment).trim() || null : null,
          },
        })
        .returning();

      res.status(201).json(created);
    } catch (err: any) {
      if (err?.code === "23505") {
        res.status(409).json({ error: "Vous avez déjà noté ce vendeur pour cette annonce" });
        return;
      }
      throw err;
    }
  },
);

// ── GET /users/:userId/ratings ───────────────────────────────────────────────
router.get(
  "/users/:userId/ratings",
  async (req: Request, res: Response): Promise<void> => {
    const userIdNum = Number(req.params["userId"]);
    if (!Number.isInteger(userIdNum) || userIdNum <= 0) {
      res.status(400).json({ error: "userId invalide" });
      return;
    }

    const [aggregateRow] = await db
      .select({ avgRating: avg(sellerRatingsTable.rating), ratingCount: count() })
      .from(sellerRatingsTable)
      .where(eq(sellerRatingsTable.sellerId, userIdNum));

    const ratings = await db
      .select()
      .from(sellerRatingsTable)
      .where(eq(sellerRatingsTable.sellerId, userIdNum))
      .orderBy(desc(sellerRatingsTable.createdAt))
      .limit(50);

    res.json({
      avgRating:   aggregateRow?.avgRating != null
        ? Math.round(Number(aggregateRow.avgRating) * 10) / 10
        : null,
      ratingCount: Number(aggregateRow?.ratingCount ?? 0),
      ratings,
    });
  },
);

export default router;
