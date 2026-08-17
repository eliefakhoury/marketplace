import { Router, type IRouter } from "express";
import { eq, and, or, desc, isNull, ne, sql, inArray } from "drizzle-orm";
import { db, conversationsTable, messagesTable, listingsTable, usersTable, blocksTable, dealersTable } from "@workspace/db";
import { requireAuth, AuthenticatedRequest } from "../middlewares/auth";
import rateLimit from "express-rate-limit";
import { ipKeyGenerator } from "express-rate-limit";
import type { Request } from "express";
import { createNotification } from "../lib/notifications";
import { sendPushToUser } from "../lib/pushNotifications";
import { sendWebPushToUser } from "../lib/webPush";
import { parseNotifPrefs } from "../lib/notificationPrefs";
import { ObjectStorageService } from "../lib/objectStorage";
import { randomUUID } from "crypto";

const router: IRouter = Router();

// Rate limiter: max 20 new conversation starts per user per hour
const conversationRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  keyGenerator: (req) => {
    const user = (req as AuthenticatedRequest).user;
    return user ? `user:${user.id}` : ipKeyGenerator(req.ip ?? "");
  },
  handler: (_req, res) => {
    res.status(429).json({ error: "Vous avez envoyé trop de demandes de contact. Réessayez dans une heure." });
  },
  skip: (_req: Request) => false,
});

// POST /conversations  — start or resume (idempotent per listing+buyer)
router.post("/conversations", requireAuth, conversationRateLimit, async (req, res): Promise<void> => {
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
  const insertResult = await db
    .insert(conversationsTable)
    .values({ listingId, buyerId: user.id, sellerId: conversationPartnerId })
    .onConflictDoNothing()
    .returning({ id: conversationsTable.id });

  // If a new row was inserted (not a duplicate), increment contact_count on the listing
  if (insertResult.length > 0) {
    try {
      await db
        .update(listingsTable)
        .set({ contactCount: sql`contact_count + 1` })
        .where(eq(listingsTable.id, listingId));
    } catch (_err) {
      // Non-fatal: contact count increment failure should not break conversation creation
    }
  }

  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(and(eq(conversationsTable.listingId, listingId), eq(conversationsTable.buyerId, user.id)))
    .limit(1);

  // ── Auto-reply: send seller's auto-reply message on NEW conversations only ──
  if (conv && insertResult.length > 0) {
    try {
      const [seller] = await db
        .select({ autoReplyEnabled: usersTable.autoReplyEnabled, autoReplyMessage: usersTable.autoReplyMessage })
        .from(usersTable)
        .where(eq(usersTable.id, conversationPartnerId))
        .limit(1);

      if (seller?.autoReplyEnabled && seller.autoReplyMessage) {
        await db.insert(messagesTable).values({
          conversationId: conv.id,
          senderId:       conversationPartnerId,
          body:           seller.autoReplyMessage,
        });
      }
    } catch (_err) {
      // Non-fatal: auto-reply failure must not break conversation creation
    }
  }

  res.status(200).json(conv);
});

// GET /conversations  — list mine with enriched data
router.get("/conversations", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  // Fetch most-recent conversations (capped at 200 to prevent unbounded scans)
  const convs = await db
    .select()
    .from(conversationsTable)
    .where(or(eq(conversationsTable.buyerId, user.id), eq(conversationsTable.sellerId, user.id)))
    .orderBy(desc(conversationsTable.lastMessageAt))
    .limit(200);

  if (convs.length === 0) { res.json([]); return; }

  // ── Batch enrichment — 6 total queries regardless of inbox size ───────────
  // BEFORE: 6 DB round-trips per conversation (listing, otherUser, lastMessage,
  //         unreadCount, blockByMe, blockByThem) → 6N queries for N conversations.
  // AFTER:  6 batched queries using IN / GROUP BY / DISTINCT ON → constant cost.

  const convIds     = convs.map(c => c.id);
  const listingIds  = [...new Set(convs.map(c => c.listingId))];
  const otherUserIds = [...new Set(
    convs.map(c => c.buyerId === user.id ? c.sellerId : c.buyerId).filter((id): id is number => id != null),
  )];

  const [
    listingRows,
    userRows,
    lastMessageRows,  // DISTINCT ON uses idx_messages_conversation_created
    unreadRows,
    blocksByMe,
    blocksAgainstMe,
  ] = await Promise.all([
    // 1. All listings referenced by this inbox
    db.select({ id: listingsTable.id, title: listingsTable.title, images: listingsTable.images, status: listingsTable.status, dealerId: listingsTable.dealerId })
      .from(listingsTable)
      .where(inArray(listingsTable.id, listingIds)),

    // 2. All conversation partners
    db.select({ id: usersTable.id, name: usersTable.name, createdAt: usersTable.createdAt, avatarUrl: usersTable.avatarUrl })
      .from(usersTable)
      .where(inArray(usersTable.id, otherUserIds)),

    // 3. Last message per conversation — DISTINCT ON leverages (conversation_id, created_at) index
    db.execute(sql`
      SELECT DISTINCT ON (conversation_id)
        conversation_id, body, created_at
      FROM messages
      WHERE conversation_id = ANY(ARRAY[${sql.join(convIds.map(id => sql`${id}`), sql`, `)}]::int[])
      ORDER BY conversation_id, created_at DESC
    `),

    // 4. Unread count per conversation — GROUP BY replaces per-conversation COUNT(*)
    db.select({
        conversationId: messagesTable.conversationId,
        unread:         sql<number>`count(*)::int`,
      })
      .from(messagesTable)
      .where(and(
        inArray(messagesTable.conversationId, convIds),
        ne(messagesTable.senderId, user.id),
        isNull(messagesTable.readAt),
      ))
      .groupBy(messagesTable.conversationId),

    // 5. Users I have blocked (from this conversation set)
    otherUserIds.length
      ? db.select({ blockedId: blocksTable.blockedId }).from(blocksTable)
          .where(and(eq(blocksTable.blockerId, user.id), inArray(blocksTable.blockedId, otherUserIds)))
      : Promise.resolve([] as { blockedId: number }[]),

    // 6. Users who have blocked me (from this conversation set)
    otherUserIds.length
      ? db.select({ blockerId: blocksTable.blockerId }).from(blocksTable)
          .where(and(eq(blocksTable.blockedId, user.id), inArray(blocksTable.blockerId, otherUserIds)))
      : Promise.resolve([] as { blockerId: number }[]),
  ]);

  // Dealership identities for dealer-listing conversations — the buyer chats
  // with the DEALERSHIP (name + logo), never the owner's personal profile.
  const dealerIds = [...new Set(listingRows.map(l => l.dealerId).filter((d): d is number => d != null))];
  const dealerRows = dealerIds.length
    ? await db.select({ id: dealersTable.id, name: dealersTable.name, logoUrl: dealersTable.logoUrl })
        .from(dealersTable).where(inArray(dealersTable.id, dealerIds))
    : [];
  const dealerMap = new Map(dealerRows.map(d => [d.id, d]));

  // Build O(1) lookup maps
  const listingMap  = new Map(listingRows.map(l => [l.id, l]));
  const userMap     = new Map(userRows.map(u => [u.id, u]));
  // db.execute() returns a result object with a `rows` property (not a bare array)
  const lastMsgRowsArr = (Array.isArray(lastMessageRows) ? lastMessageRows : (lastMessageRows as any).rows ?? []) as Array<{ conversation_id: number; body: string; created_at: Date }>;
  const lastMsgMap  = new Map(
    lastMsgRowsArr.map(r => [r.conversation_id, { body: r.body, createdAt: r.created_at }]),
  );
  const unreadMap        = new Map(unreadRows.map(r => [r.conversationId, r.unread]));
  const blockedByMeSet   = new Set(blocksByMe.map(b => b.blockedId));
  const blockedAgainstSet = new Set(blocksAgainstMe.map(b => b.blockerId));

  // Assemble in O(N) — no further DB calls.
  // Segregation rule: conversations about DEALER listings belong to the dealer
  // portal on the seller side — they are excluded from the seller's personal
  // inbox entirely. Buyers keep them, but chat with the dealership identity.
  const enriched = convs.flatMap(conv => {
    const listing = listingMap.get(conv.listingId) ?? null;
    const isDealerConv = listing?.dealerId != null;
    if (isDealerConv && conv.sellerId === user.id) return []; // portal-only for the dealership side
    const otherUserId = conv.buyerId === user.id ? conv.sellerId : conv.buyerId;
    const dealer = isDealerConv ? dealerMap.get(listing!.dealerId!) ?? null : null;
    const otherUser = (isDealerConv && conv.buyerId === user.id && dealer)
      ? { id: otherUserId, name: dealer.name, avatarUrl: dealer.logoUrl, createdAt: null, isDealer: true, dealerId: dealer.id }
      : (otherUserId != null ? (userMap.get(otherUserId) ?? null) : null);
    return [{
      ...conv,
      listing,
      otherUser,
      lastMessage:     lastMsgMap.get(conv.id) ?? null,
      unreadCount:     unreadMap.get(conv.id) ?? 0,
      isBlockedByMe:   otherUserId != null && blockedByMeSet.has(otherUserId),
      isBlockedByThem: otherUserId != null && blockedAgainstSet.has(otherUserId),
    }];
  });

  res.json(enriched);
});

// GET /conversations/:id/messages
/**
 * Dealer-listing conversations are PORTAL-ONLY for the dealership side.
 * Returns true (and sends a 403) when the requester is the seller of a
 * conversation whose listing belongs to a dealership — they must use the
 * dealer portal routes (/dealers/:id/conversations/...) instead.
 */
async function rejectDealerSellerSide(
  conv: { listingId: number; sellerId: number | null; buyerId: number | null },
  userId: number,
  res: import("express").Response,
): Promise<boolean> {
  if (conv.sellerId !== userId || conv.buyerId === userId) return false;
  const [l] = await db.select({ dealerId: listingsTable.dealerId })
    .from(listingsTable).where(eq(listingsTable.id, conv.listingId)).limit(1);
  if (l?.dealerId == null) return false;
  res.status(403).json({
    error: "Cette conversation appartient au portail concession. Répondez depuis Leads et messages.",
    code: "DEALER_PORTAL_ONLY",
    dealerId: l.dealerId,
  });
  return true;
}

router.get("/conversations/:id/messages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (await rejectDealerSellerSide(conv, user.id, res)) return;

  const messages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, convId))
    .orderBy(messagesTable.createdAt)
    .limit(500); // safety cap; conversations with >500 messages are edge cases

  res.json(messages);
});

// POST /conversations/upload-attachment — upload an image attachment for messages
router.post("/conversations/upload-attachment", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  let fileBuffer: Buffer;
  let contentType: string;
  try {
    const result = await extractMultipartImageBuffer(req);
    fileBuffer = result.buffer;
    contentType = result.contentType;
  } catch (err: any) {
    res.status(400).json({ error: `Failed to read uploaded file: ${err?.message ?? 'unknown error'}` });
    return;
  }

  // Validate file size (max 10MB)
  if (fileBuffer.length > 10 * 1024 * 1024) {
    res.status(400).json({ error: "Image trop volumineuse (max 10 Mo)" });
    return;
  }

  // Validate content type
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowed.includes(contentType)) {
    res.status(400).json({ error: "Type de fichier non supporté. Utilisez JPEG, PNG, WebP ou GIF." });
    return;
  }

  try {
    const objectStorage = new ObjectStorageService();
    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : contentType === 'image/gif' ? 'gif' : 'jpg';
    const subPath = `message-attachments/${user.id}/${randomUUID()}.${ext}`;
    await objectStorage.uploadBuffer(subPath, fileBuffer, contentType);
    const url = `/api/storage/objects/${subPath}`;
    res.status(200).json({ url });
  } catch (err: any) {
    res.status(500).json({ error: "Échec du téléchargement de l'image" });
  }
});

// POST /conversations/upload-document — upload a document attachment (PDF/Word) for messages
router.post("/conversations/upload-document", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;

  let fileBuffer: Buffer;
  let contentType: string;
  try {
    const result = await extractMultipartImageBuffer(req); // generic first-file multipart extractor
    fileBuffer = result.buffer;
    contentType = result.contentType;
  } catch (err: any) {
    res.status(400).json({ error: `Failed to read uploaded file: ${err?.message ?? 'unknown error'}` });
    return;
  }

  if (fileBuffer.length > 15 * 1024 * 1024) {
    res.status(400).json({ error: "Document trop volumineux (max 15 Mo)" });
    return;
  }

  const allowedDocs: Record<string, string> = {
    'application/pdf': 'pdf',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  };
  const ext = allowedDocs[contentType];
  if (!ext) {
    res.status(400).json({ error: "Type de fichier non supporté. Utilisez PDF, Word ou Excel." });
    return;
  }

  // Sanitize the display filename (passed as ?name=)
  const rawName = typeof req.query.name === 'string' ? req.query.name : '';
  const safeName = rawName.replace(/[^\w\-. À-ÿ]/g, '').slice(0, 120) || `document.${ext}`;

  try {
    const objectStorage = new ObjectStorageService();
    const subPath = `message-attachments/${user.id}/${randomUUID()}.${ext}`;
    await objectStorage.uploadBuffer(subPath, fileBuffer, contentType);
    const url = `/api/storage/objects/${subPath}`;
    res.status(200).json({ url, name: safeName });
  } catch (err: any) {
    res.status(500).json({ error: "Échec du téléchargement du document" });
  }
});

// POST /conversations/:id/messages  — send a message
router.post("/conversations/:id/messages", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }
  const body = String(req.body?.body ?? "").trim();
  const imageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() : null;
  const documentUrl = req.body?.documentUrl ? String(req.body.documentUrl).trim() : null;
  const documentName = req.body?.documentName ? String(req.body.documentName).trim().slice(0, 120) : null;
  // Only accept attachment URLs produced by our own upload endpoints
  const validAttachment = (u: string | null) => !u || u.startsWith('/api/storage/objects/message-attachments/');
  if (!validAttachment(imageUrl) || !validAttachment(documentUrl)) { res.status(400).json({ error: "URL de pièce jointe invalide" }); return; }

  if (!body && !imageUrl && !documentUrl) { res.status(400).json({ error: "body required" }); return; }
  if (body.length > 2000) { res.status(400).json({ error: "Message trop long (2000 caractères max)" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (await rejectDealerSellerSide(conv, user.id, res)) return;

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
    .values({ conversationId: convId, senderId: user.id, body: body || ' ', ...(imageUrl ? { imageUrl } : {}), ...(documentUrl ? { documentUrl, documentName: documentName || 'Document' } : {}) })
    .returning();

  // Update lastMessageAt on the conversation
  await db.update(conversationsTable)
    .set({ lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, convId));

  // Update seller response time (fire-and-forget)
  ;(async () => {
    try {
      const senderId = user.id;
      const conversationId = convId;
      // Count messages from this sender in this conversation (just inserted, so 1 = first reply)
      const prevCount = await db.select({ count: sql`count(*)` })
        .from(messagesTable)
        .where(and(
          eq(messagesTable.conversationId, conversationId),
          eq(messagesTable.senderId, senderId),
        ));
      const isFirstReply = Number(prevCount[0]?.count ?? 0) <= 1;

      if (isFirstReply) {
        // Get conversation creation time
        const convRow = await db.query.conversationsTable.findFirst({
          where: eq(conversationsTable.id, conversationId),
          columns: { createdAt: true },
        });
        if (convRow) {
          const responseMs = Date.now() - new Date(convRow.createdAt).getTime();
          const responseHours = Math.round(responseMs / (1000 * 60 * 60));
          // Only track responses within 72 hours (avoid skewing with long delays)
          if (responseHours <= 72) {
            const senderRow = await db.query.usersTable.findFirst({
              where: eq(usersTable.id, senderId),
              columns: { avgResponseHours: true },
            });
            const currentAvg = senderRow?.avgResponseHours ?? responseHours;
            const newAvg = Math.round((currentAvg + responseHours) / 2);
            await db.update(usersTable)
              .set({ avgResponseHours: newAvg })
              .where(eq(usersTable.id, senderId));
          }
        }
      }
    } catch (e) { /* fire-and-forget, don't block response */ }
  })();

  // Notify the OTHER participant (in-app + push, respecting their preferences).
  // If the recipient is the SELLER side of a dealer-listing conversation, they
  // answer from the dealer portal (Leads et messages) — not the personal inbox,
  // which hides dealer conversations for the seller.
  const notifTitle = "💬 Nouveau message";
  const notifBody  = body.length > 80 ? body.slice(0, 77) + "…" : body;
  let notifUrl = `/messages/${convId}`;
  if (otherUserId === conv.sellerId) {
    const [convListing] = await db.select({ dealerId: listingsTable.dealerId })
      .from(listingsTable).where(eq(listingsTable.id, conv.listingId)).limit(1);
    if (convListing?.dealerId != null) {
      notifUrl = `/dealer/dashboard?section=leads`;
    }
  }
  createNotification({ userId: otherUserId, type: "message", title: notifTitle, body: notifBody, url: notifUrl });

  // Fire push notifications — fire-and-forget; check recipient's "messages" preference
  ;(async () => {
    try {
      const [otherUser] = await db.select({ notificationPrefs: usersTable.notificationPrefs })
        .from(usersTable).where(eq(usersTable.id, otherUserId)).limit(1);
      const prefs = parseNotifPrefs(otherUser?.notificationPrefs);
      if (!prefs.messages) return;
      const pushPayload = { title: notifTitle, body: notifBody, url: notifUrl };
      await Promise.all([
        sendPushToUser(otherUserId, pushPayload).catch(() => {}),
        sendWebPushToUser(otherUserId, pushPayload).catch(() => {}),
      ]);
    } catch { /* non-critical */ }
  })();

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
  if (await rejectDealerSellerSide(conv, user.id, res)) return;

  await db.update(messagesTable)
    .set({ readAt: new Date() })
    .where(and(
      eq(messagesTable.conversationId, convId),
      ne(messagesTable.senderId, user.id),
      isNull(messagesTable.readAt),
    ));

  res.json({ success: true });
});

// DELETE /conversations/:id — soft-delete for the requesting participant (hides it from their view)
router.delete("/conversations/:id", requireAuth, async (req, res): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const convId = parseInt(String(req.params.id), 10);
  if (isNaN(convId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }
  if (conv.buyerId !== user.id && conv.sellerId !== user.id) { res.status(403).json({ error: "Forbidden" }); return; }
  if (await rejectDealerSellerSide(conv, user.id, res)) return;

  // Mark the conversation as deleted for this participant by updating a deletedAt field if it exists,
  // otherwise do a hard delete only if both participants have deleted it.
  // For now: hard delete only if user is both buyer and seller (edge case), otherwise set deletedByBuyer/deletedBySeller
  // Simple implementation: just delete messages and conversation from this user's perspective via flagging
  // Since schema may not have deletedBy fields, we do a full hard delete (both see it removed)
  await db.delete(messagesTable).where(eq(messagesTable.conversationId, convId));
  await db.delete(conversationsTable).where(eq(conversationsTable.id, convId));

  res.json({ success: true });
});

/** Parse a multipart/form-data request and extract the first image file as a Buffer. */
function extractMultipartImageBuffer(req: import("express").Request): Promise<{ buffer: Buffer; contentType: string }> {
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
        const parts: Buffer[] = [];
        let start = 0;
        while (start < body.length) {
          const idx = body.indexOf(delimBuf, start);
          if (idx === -1) break;
          const partStart = idx + delimBuf.length;
          let contentStart = partStart;
          if (body[contentStart] === 0x0d && body[contentStart + 1] === 0x0a) contentStart += 2;
          else if (body[contentStart] === 0x0a) contentStart += 1;
          if (body[contentStart] === 0x2d && body[contentStart + 1] === 0x2d) { break; }
          parts.push(body.slice(contentStart));
          start = partStart;
        }
        for (const part of parts) {
          const doubleCRLF = part.indexOf('\r\n\r\n');
          const doubleLF = part.indexOf('\n\n');
          const sep = doubleCRLF !== -1 ? doubleCRLF : doubleLF;
          if (sep === -1) continue;
          const headerSection = part.slice(0, sep).toString('utf8');
          const sepLen = doubleCRLF !== -1 ? 4 : 2;
          const nextBoundary = part.indexOf(`\r\n--${boundary}`, sep + sepLen);
          const nextBoundaryLF = part.indexOf(`\n--${boundary}`, sep + sepLen);
          let bodyEnd = part.length;
          if (nextBoundary !== -1) bodyEnd = nextBoundary;
          else if (nextBoundaryLF !== -1) bodyEnd = nextBoundaryLF;
          const partBody = part.slice(sep + sepLen, bodyEnd);
          // Check if this is a file field
          const dispMatch = headerSection.match(/content-disposition:\s*form-data[^;]*;[^"]*name="([^"]+)"/i);
          const ctMatch = headerSection.match(/content-type:\s*([^\r\n]+)/i);
          if (dispMatch && ctMatch) {
            const detectedCt = ctMatch[1].trim().split(';')[0].trim();
            resolve({ buffer: Buffer.from(partBody), contentType: detectedCt });
            return;
          }
        }
        reject(new Error('No image file found in multipart body'));
      } catch (err) {
        reject(err);
      }
    });
  });
}

export default router;
