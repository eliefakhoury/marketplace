import { Router, type IRouter } from "express";
import { eq, and, or, desc, isNull, ne, sql } from "drizzle-orm";
import { db, conversationsTable, messagesTable, listingsTable, usersTable, blocksTable, dealersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import { createNotification } from "../lib/notifications";
import { createCallSession } from "../lib/voipProxy";

const router: IRouter = Router();

// POST /conversations  — start or resume (idempotent per listing+buyer)
router.post("/conversations", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const listingId = Number(req.body?.listingId);
  if (!listingId || isNaN(listingId)) {
    res.status(400).json({ error: "listingId required" });
    return;
  }

  // Identity must be verified before contacting any seller
  if (!user.identityVerifiedAt) {
    res.status(403).json({ code: "IDENTITY_NOT_VERIFIED", error: "Vous devez vérifier votre identité pour contacter un vendeur." });
    return;
  }

  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }

  // For managed listings, route to the assigned admin.
  // For dealer listings, always route to the dealer's primary account (not a staff member's userId).
  // Otherwise route to whoever posted the listing.
  let conversationPartnerId: number;
  if (listing.wantsManagedService && listing.managedByAdminId != null) {
    conversationPartnerId = listing.managedByAdminId;
  } else if (listing.dealerId != null) {
    const [dealer] = await db
      .select({ userId: dealersTable.userId })
      .from(dealersTable)
      .where(eq(dealersTable.id, listing.dealerId))
      .limit(1);
    conversationPartnerId = dealer?.userId ?? listing.userId;
  } else {
    conversationPartnerId = listing.userId;
  }

  if (conversationPartnerId === user.id) {
    res.status(400).json({ error: "Cannot start a conversation with yourself" });
    return;
  }

  // Atomic upsert — insert with ON CONFLICT DO NOTHING, then fetch
  await db
    .insert(conversationsTable)
    .values({ listingId, buyerId: user.id, sellerId: conversationPartnerId })
    .onConflictDoNothing();

  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(and(eq(conversationsTable.listingId, listingId), eq(conversationsTable.buyerId, user.id)))
    .limit(1);

  res.status(200).json(conv);
});

// GET /conversations  — list mine with enriched data
router.get("/conversations", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  // Fetch all conversations I'm a participant of
  const convs = await db
    .select()
    .from(conversationsTable)
    .where(or(eq(conversationsTable.buyerId, user.id), eq(conversationsTable.sellerId, user.id)))
    .orderBy(desc(conversationsTable.lastMessageAt));

  if (convs.length === 0) { res.json([]); return; }

  // Enrich each conversation
  const enriched = await Promise.all(convs.map(async (conv) => {
    const otherUserId = conv.buyerId === user.id ? conv.sellerId : conv.buyerId;

    const [listing] = await db
      .select({ title: listingsTable.title, images: listingsTable.images })
      .from(listingsTable).where(eq(listingsTable.id, conv.listingId)).limit(1);

    const [otherUser] = await db
      .select({ id: usersTable.id, name: usersTable.name, createdAt: usersTable.createdAt, avatarUrl: usersTable.avatarUrl })
      .from(usersTable).where(eq(usersTable.id, otherUserId)).limit(1);

    const [lastMsg] = await db
      .select({ body: messagesTable.body, createdAt: messagesTable.createdAt })
      .from(messagesTable)
      .where(eq(messagesTable.conversationId, conv.id))
      .orderBy(desc(messagesTable.createdAt))
      .limit(1);

    const [{ count: unreadCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(messagesTable)
      .where(and(
        eq(messagesTable.conversationId, conv.id),
        ne(messagesTable.senderId, user.id),
        isNull(messagesTable.readAt),
      ));

    const [blockByMe]   = await db.select({ id: blocksTable.id }).from(blocksTable)
      .where(and(eq(blocksTable.blockerId, user.id), eq(blocksTable.blockedId, otherUserId))).limit(1);
    const [blockByThem] = await db.select({ id: blocksTable.id }).from(blocksTable)
      .where(and(eq(blocksTable.blockerId, otherUserId), eq(blocksTable.blockedId, user.id))).limit(1);

    return {
      ...conv,
      listing:         listing ?? null,
      otherUser:       otherUser ?? null,
      lastMessage:     lastMsg ?? null,
      unreadCount:     unreadCount ?? 0,
      isBlockedByMe:   !!blockByMe,
      isBlockedByThem: !!blockByThem,
    };
  }));

  res.json(enriched);
});

// GET /conversations/:id/messages
router.get("/conversations/:id/messages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const messages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, convId))
    .orderBy(messagesTable.createdAt);

  res.json(messages);
});

// POST /conversations/:id/messages  — send a message
router.post("/conversations/:id/messages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const body = String(req.body?.body ?? "").trim();

  if (!body) { res.status(400).json({ error: "body required" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  // Block check — either direction prevents messaging
  const otherUserId = conv.buyerId === user.id ? conv.sellerId : conv.buyerId;
  const [blockByMe]   = await db.select({ id: blocksTable.id }).from(blocksTable)
    .where(and(eq(blocksTable.blockerId, user.id), eq(blocksTable.blockedId, otherUserId))).limit(1);
  const [blockByThem] = await db.select({ id: blocksTable.id }).from(blocksTable)
    .where(and(eq(blocksTable.blockerId, otherUserId), eq(blocksTable.blockedId, user.id))).limit(1);
  if (blockByMe || blockByThem) {
    res.status(403).json({ error: "Messaging is blocked" }); return;
  }

  const [message] = await db
    .insert(messagesTable)
    .values({ conversationId: convId, senderId: user.id, body })
    .returning();

  // Update lastMessageAt on the conversation
  await db.update(conversationsTable)
    .set({ lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, convId));

  // Notify the OTHER participant
  createNotification({
    userId: otherUserId,
    type: "message",
    title: "💬 Nouveau message",
    body: body.length > 80 ? body.slice(0, 77) + "…" : body,
    url: "/messages",
  });

  res.status(201).json(message);
});

// PUT /conversations/:id/read  — mark all unread messages as read (for me)
router.put("/conversations/:id/read", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  await db.update(messagesTable)
    .set({ readAt: new Date() })
    .where(and(
      eq(messagesTable.conversationId, convId),
      ne(messagesTable.senderId, user.id),
      isNull(messagesTable.readAt),
    ));

  res.json({ success: true });
});

// POST /conversations/:id/call  — initiate masked VoIP call
router.post("/conversations/:id/call", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const [buyer]  = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, conv.buyerId)).limit(1);
  const [seller] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, conv.sellerId)).limit(1);

  if (!buyer || !seller) { res.status(500).json({ error: "Could not find participants" }); return; }

  const session = await createCallSession(convId, buyer.phone, seller.phone);

  // Return only the dial-in number appropriate to the caller — never expose both
  const dialNumber = user.id === conv.buyerId ? session.buyerNumber : session.sellerNumber;
  res.json({ sessionSid: session.sessionSid, dialNumber, expiresAt: session.expiresAt });
});

export default router;
